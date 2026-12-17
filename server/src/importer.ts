/**
 * Validation for JSON workspace import. The checks cover everything the database enforces
 * (types, ranges, references), so a bad file is rejected with readable errors instead of a
 * constraint violation — and nothing is replaced unless the whole file is valid.
 */
import type { Workspace } from '@utmos/shared';
import { z } from 'zod';

const id = z.string().min(1).max(200);
const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'must be an ISO date');
const lvl = z.number().int().min(0).max(7);

const concept = z.looseObject({
  id,
  name: z.string().min(1),
  domain: z.string(),
  parentId: z.string().nullable(),
  prereqIds: z.array(z.string()),
  relatedIds: z.array(z.string()),
  objective: z.string(),
  targetLevel: lvl,
  effectiveLevel: lvl,
  levelHistory: z.array(z.looseObject({ at: isoDate, kind: z.string(), level: lvl, effectiveLevel: lvl })),
  stageStatus: z.record(z.string(), z.looseObject({ state: z.enum(['not_started', 'in_progress', 'complete']), checklist: z.record(z.string(), z.boolean()), artifacts: z.array(z.looseObject({ id, kind: z.string(), title: z.string() })) })),
  misconceptions: z.array(z.string()),
  gaps: z.array(z.string()),
  importance: z.number().int().min(1).max(5),
  timeInvested: z.number().min(0),
  createdAt: isoDate,
  conceptType: z.string(),
  intendedUse: z.string(),
  status: z.enum(['active', 'paused', 'archived']),
  currentStage: z.number().int().min(0).max(13),
  diagnosticQuestions: z.array(z.looseObject({ id, prompt: z.string(), options: z.array(z.string()) })),
  stagePlans: z.record(z.string(), z.unknown()),
  exercises: z.array(z.looseObject({ id, rung: z.number().int().min(0).max(13), hints: z.array(z.string()).length(5), timeBoxMin: z.number() })),
  coverage: z.record(z.string(), z.string()),
});

const evidence = z.looseObject({
  id,
  conceptId: id,
  level: lvl,
  type: z.enum(['quiz', 'teachback', 'lab', 'implementation', 'debug', 'optimization', 'adr', 'transfer', 'retention']),
  artifactRef: z.string().nullable(),
  score: z.number().min(0).max(1),
  rubric: z.record(z.string(), z.number()),
  hintMax: z.number().int().min(0).max(5),
  aiAssisted: z.boolean(),
  confidenceBefore: z.number().int().min(1).max(5).nullable(),
  date: isoDate,
  passed: z.boolean(),
});

const card = z.looseObject({
  id,
  conceptId: id,
  type: z.enum(['qa', 'predict', 'explain', 'diagram', 'implement', 'debug']),
  front: z.string(),
  back: z.string(),
  importance: z.number().int().min(1).max(5),
  fsrs: z.looseObject({
    stability: z.number(),
    difficulty: z.number(),
    due: isoDate,
    lastReview: isoDate.nullable(),
    reps: z.number(),
    lapses: z.number(),
    state: z.enum(['new', 'learning', 'review', 'relearning']),
  }),
  createdAt: isoDate,
});

const reviewLog = z.looseObject({ id, cardId: id, conceptId: id, rating: z.number().int().min(1).max(4), reviewedAt: isoDate });
const session = z.looseObject({ id, date: isoDate, budgetMin: z.number().int().min(0).max(1000), mode: z.string(), plannedSteps: z.array(z.unknown()), completedSteps: z.array(z.string()) });
const journal = z.looseObject({ id, template: z.string(), conceptId: z.string().nullable(), fields: z.record(z.string(), z.string()), date: isoDate });
const attempt = z.looseObject({ id, conceptId: id, exerciseId: z.string(), rung: z.number().int(), hintMax: z.number().int().min(0).max(5), aiAssisted: z.boolean(), passed: z.boolean(), date: isoDate });
const task = z.looseObject({ id, conceptId: z.string().nullable(), kind: z.enum(['remediation', 'delayed-check']), title: z.string(), due: isoDate, doneAt: isoDate.nullable() });
const prompt = z.looseObject({ id, name: z.string(), stage: z.number().int().min(0).max(13).nullable(), template: z.string() });
const tool = z.looseObject({ id, name: z.string() });
const orch = z.looseObject({ stage: z.number().int().min(0).max(13), activity: z.string(), aiAllowed: z.string() });
const webhookEvent = z.looseObject({ id, receivedAt: isoDate, status: z.enum(['recorded', 'journaled', 'rejected']) });

const settings = z.looseObject({
  dailyBudgetMin: z.number(),
  preferredTimes: z.array(z.string()),
  targetRetention: z.number().min(0.5).max(0.99),
  aiStrictness: z.enum(['strict', 'balanced', 'exploratory']),
  theme: z.enum(['system', 'light', 'dark']),
  scheduler: z.enum(['fsrs', 'sm2']),
  maxReviewsPerDay: z.number(),
  newCardsPerDay: z.number(),
  clockOffsetDays: z.number(),
  timezone: z.string(),
  lastActiveAt: isoDate.nullable(),
  defaultMode: z.string(),
});

export const workspaceSchema = z.object({
  format: z.literal('utmos-workspace', { error: 'not a UTMOS workspace export (format must be "utmos-workspace")' }),
  version: z.literal(1, { error: 'unsupported export version (this app reads version 1)' }),
  exportedAt: z.string().optional(),
  settings,
  concepts: z.array(concept),
  evidence: z.array(evidence),
  cards: z.array(card),
  reviewLogs: z.array(reviewLog),
  sessions: z.array(session),
  journal: z.array(journal),
  attempts: z.array(attempt),
  tasks: z.array(task),
  prompts: z.array(prompt),
  tools: z.array(tool),
  orchestration: z.array(orch),
  webhookEvents: z.array(webhookEvent).default([]),
});

export function validateWorkspace(input: unknown): { ok: true; ws: Workspace } | { ok: false; errors: string[] } {
  const r = workspaceSchema.safeParse(input);
  if (!r.success) {
    return { ok: false, errors: r.error.issues.slice(0, 25).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
  }
  const ws = r.data as unknown as Workspace;
  const errors: string[] = [];
  const dupes = (name: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const x of ids) {
      if (seen.has(x)) errors.push(`${name}: duplicate id "${x}"`);
      seen.add(x);
    }
    return seen;
  };
  const conceptIds = dupes('concepts', ws.concepts.map((c) => c.id));
  const cardIds = dupes('cards', ws.cards.map((c) => c.id));
  for (const [name, list] of [
    ['evidence', ws.evidence],
    ['reviewLogs', ws.reviewLogs],
    ['sessions', ws.sessions],
    ['journal', ws.journal],
    ['attempts', ws.attempts],
    ['tasks', ws.tasks],
    ['prompts', ws.prompts],
    ['tools', ws.tools],
    ['webhookEvents', ws.webhookEvents],
  ] as const)
    dupes(name, (list as { id: string }[]).map((x) => x.id));
  dupes('orchestration', ws.orchestration.map((o) => String(o.stage)));
  const ref = (name: string, items: { id: string; conceptId: string | null }[]) => {
    for (const x of items) if (x.conceptId && !conceptIds.has(x.conceptId)) errors.push(`${name} ${x.id}: unknown conceptId "${x.conceptId}"`);
  };
  ref('evidence', ws.evidence);
  ref('cards', ws.cards);
  ref('attempts', ws.attempts);
  ref('tasks', ws.tasks);
  for (const l of ws.reviewLogs) if (!cardIds.has(l.cardId)) errors.push(`reviewLogs ${l.id}: unknown cardId "${l.cardId}"`);
  return errors.length ? { ok: false, errors: errors.slice(0, 25) } : { ok: true, ws };
}
