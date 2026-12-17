/**
 * Builds the seeded workspace: three fully-populated demo concepts (HTTP, async C#/.NET,
 * distributed systems) plus small prerequisite concepts, with review history, evidence at
 * two or more levels each, delayed-check tasks and journal entries — all relative to `now`.
 */
import { buildEvidence, createCard, recordEvidence, takeDiagnostic } from '../../engines/actions';
import { buildKnowledgeMap, createConcept, genericStagePlans } from '../../engines/decomposition';
import { emptyStageStatus } from '../../engines/lifecycle';
import { reviewCard } from '../../engines/scheduler';
import type {
  Attempt,
  Card,
  Concept,
  Evidence,
  JournalEntry,
  Rating,
  ReviewLog,
  Session,
  Settings,
  Task,
  Workspace,
} from '../../types';
import { DAY_MS, uid } from '../../util';
import { DEFAULT_ORCHESTRATION, DEFAULT_TOOLS } from '../tools';
import { PROMPTS } from '../prompts';
import { ASYNC_DEMO } from './async-dotnet';
import { DISTRIBUTED_DEMO, PREREQ_DEMOS } from './distributed';
import { HTTP_DEMO } from './http';
import type { DemoSpec } from './types';

export const DEMO_SPECS: DemoSpec[] = [HTTP_DEMO, ASYNC_DEMO, DISTRIBUTED_DEMO];

export function defaultSettings(timezone = 'UTC', now = new Date()): Settings {
  return {
    dailyBudgetMin: 60,
    preferredTimes: ['07:30'],
    targetRetention: 0.9,
    aiStrictness: 'strict',
    theme: 'system',
    scheduler: 'fsrs',
    maxReviewsPerDay: 100,
    newCardsPerDay: 15,
    clockOffsetDays: 0,
    timezone,
    lastActiveAt: now.toISOString(),
    recoveryDismissedAt: null,
    webhookToken: null,
    defaultMode: 'new',
  };
}

const RATING_PATTERN: Rating[] = [3, 3, 4, 2, 3, 1, 3, 3, 4, 3];
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

interface Built {
  concepts: Concept[];
  evidence: Evidence[];
  cards: Card[];
  reviewLogs: ReviewLog[];
  tasks: Task[];
  attempts: Attempt[];
  journal: JournalEntry[];
  sessions: Session[];
}

/**
 * Replays a plausible review history. With `leaveDue`, the most recent review is left undone, so the
 * card is genuinely overdue today (its history stays consistent: it was due and not yet reviewed).
 */
function simulateReviews(card: Card, start: Date, now: Date, lagDays: number, seed: number, out: ReviewLog[], leaveDue = false): Card {
  let c = card;
  let prev = card;
  let at = start;
  let i = 0;
  const opts = { targetRetention: 0.9, scheduler: 'fsrs' as const, timezone: 'UTC' };
  while (at.getTime() <= now.getTime() - lagDays * DAY_MS && i < 12) {
    const rating = RATING_PATTERN[(seed + i) % RATING_PATTERN.length];
    const r = reviewCard(c, rating, at, opts);
    prev = c;
    c = r.card;
    out.push(r.log);
    i++;
    // relearning cards are reviewed again the next day in this simulation
    at = rating === 1 ? new Date(at.getTime() + DAY_MS) : new Date(c.fsrs.due);
  }
  if (leaveDue && i >= 2) {
    out.pop();
    return prev;
  }
  return c;
}

function applyEvidenceChronologically(concept: Concept, items: Evidence[], built: Built): Concept {
  let c = concept;
  for (const ev of [...items].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))) {
    const open = built.tasks.filter((t) => !t.doneAt);
    const r = recordEvidence(c, built.evidence, open, ev, new Date(ev.date));
    c = r.concept;
    built.evidence.push(ev);
    for (const t of r.tasks) {
      const idx = built.tasks.findIndex((x) => x.id === t.id);
      if (idx >= 0) built.tasks[idx] = t;
      else built.tasks.push(t);
    }
  }
  return c;
}

export function buildDemoWorkspace(now: Date): Built {
  const built: Built = { concepts: [], evidence: [], cards: [], reviewLogs: [], tasks: [], attempts: [], journal: [], sessions: [] };
  const byKey = new Map<string, Concept>();

  // 1) Prerequisite concepts
  PREREQ_DEMOS.forEach((p, pi) => {
    const created = ago(now, p.evidenceDaysAgo + 5);
    let c = createConcept(
      { name: p.name, domain: p.domain, conceptType: p.domain === '.NET' ? 'language-feature' : 'protocol', familiarity: 2, intendedUse: 'production', targetLevel: p.targetLevel, importance: p.importance },
      created,
    );
    c = { ...c, isDemo: true, stageStatus: { ...c.stageStatus, '0': { ...emptyStageStatus(), state: 'complete', startedAt: created.toISOString(), completedAt: created.toISOString() } }, currentStage: 1 };
    const evs: Evidence[] = [
      buildEvidence({ conceptId: c.id, type: 'quiz', score: 0.9, passed: true, source: 'seed', notes: `${p.name} recognition quiz.`, date: ago(now, p.evidenceDaysAgo + 2).toISOString() }, now),
    ];
    if (p.level >= 2)
      evs.push(
        teachbackSeed(c.id, ago(now, p.evidenceDaysAgo).toISOString(), `${p.name} teach-back without notes.`),
      );
    c = applyEvidenceChronologically(c, evs, built);
    p.cards.forEach((card, i) => {
      let k = createCard({ conceptId: c.id, type: 'qa', front: card.front, back: card.back, importance: p.importance }, created);
      k = simulateReviews(k, ago(now, p.evidenceDaysAgo), now, (i + pi) % 3, i + pi, built.reviewLogs);
      built.cards.push(k);
    });
    byKey.set(p.key, c);
    built.concepts.push(c);
  });

  // 2) Full demo concepts
  for (const spec of DEMO_SPECS) {
    const created = ago(now, spec.createdDaysAgo);
    let c = createConcept(
      {
        name: spec.name,
        domain: spec.domain,
        conceptType: spec.conceptType,
        familiarity: spec.familiarity,
        intendedUse: spec.intendedUse,
        targetLevel: spec.targetLevel,
        importance: spec.importance,
        objective: spec.objective,
      },
      created,
    );
    const generic = genericStagePlans(spec.name);
    const stagePlans = { ...generic };
    for (const [k, v] of Object.entries(spec.stagePlans)) stagePlans[k] = { ...generic[k], ...v };
    c = {
      ...c,
      isDemo: true,
      levelBand: spec.levelBand,
      effort: spec.effort,
      stagePlans,
      diagnosticQuestions: spec.diagnostic.map((q, i) => ({ ...q, id: `${spec.key}-d${i + 1}` })),
      exercises: spec.exercises.map((e, i) => ({ ...e, id: `${spec.key}-ex${i + 1}` })),
      assessment: spec.assessment
        ? { ...spec.assessment, id: `${spec.key}-assessment`, questions: spec.assessment.questions.map((q, i) => ({ ...q, id: `${spec.key}-q${i + 1}` })) }
        : null,
      timeInvested: spec.progress.timeInvested,
      gaps: spec.progress.gaps ?? [],
    };
    if (spec.map) {
      const map = buildKnowledgeMap(spec.map, built.concepts, new Date(created.getTime() + DAY_MS));
      c = { ...c, knowledgeMap: { ...map, aiAssisted: false, warnings: [], verification: { checkedDocs: true, reproduced: false, crossChecked: false, versionNoted: 'Curated seed content — re-check links and versions.' } }, misconceptions: [...spec.map.misconceptions] };
    }
    // diagnostic
    if (spec.progress.diagnosticAnswers) {
      const answers = Object.fromEntries(c.diagnosticQuestions.map((q, i) => [q.id, spec.progress.diagnosticAnswers![i] ?? 0]));
      c = takeDiagnostic(c, answers, created);
    }
    // stages
    const span = Math.max(1, spec.createdDaysAgo - 2);
    spec.progress.stagesComplete.forEach((s, idx) => {
      const at = new Date(created.getTime() + ((idx + 1) / (spec.progress.stagesComplete.length + 1)) * span * DAY_MS);
      const st = c.stageStatus[String(s)] ?? emptyStageStatus();
      const acts = c.stagePlans[String(s)]?.activities ?? [];
      c.stageStatus[String(s)] = {
        ...st,
        state: 'complete',
        startedAt: st.startedAt ?? at.toISOString(),
        completedAt: st.completedAt ?? at.toISOString(),
        checklist: Object.fromEntries(acts.map((_, i) => [String(i), true])),
      };
    });
    if (spec.progress.stageInProgress != null) {
      const s = String(spec.progress.stageInProgress);
      const checked = spec.progress.checklist?.[spec.progress.stageInProgress] ?? [];
      c.stageStatus[s] = { ...c.stageStatus[s], state: 'in_progress', startedAt: ago(now, 2).toISOString(), checklist: Object.fromEntries(checked.map((i) => [String(i), true])) };
      c.currentStage = spec.progress.stageInProgress;
    }
    for (const a of spec.progress.artifacts) {
      const st = c.stageStatus[String(a.stage)];
      st.artifacts = [...st.artifacts, { id: uid('ar'), kind: a.kind, title: a.title, content: a.content, url: a.url ?? null, createdAt: (st.completedAt ?? now.toISOString()), aiAssisted: a.aiAssisted ?? false }];
    }
    if (spec.progress.misconceptions) c.misconceptions = [...new Set([...c.misconceptions, ...spec.progress.misconceptions])];

    // evidence (+ attempts for exercise-backed evidence)
    const evs: Evidence[] = spec.progress.evidence.map((d) => {
      const date = ago(now, d.daysAgo).toISOString();
      const ev = buildEvidence(
        {
          conceptId: c.id,
          type: d.type,
          score: d.score,
          passed: d.passed ?? d.score >= 0.5,
          confidenceBefore: d.confidenceBefore ?? null,
          hintMax: d.hintMax ?? 0,
          aiAssisted: d.aiAssisted,
          notesUsed: d.notesUsed,
          passesOwnTests: d.passesOwnTests,
          pasted: d.pasted,
          rubric: d.rubric,
          source: d.source ?? 'seed',
          notes: d.notes,
          date,
          artifactRef: d.source === 'assessment' ? `assessment:${spec.key}-recognition` : null,
        },
        now,
      );
      if (d.exerciseIndex != null) {
        const ex = c.exercises[d.exerciseIndex];
        const attempt: Attempt = {
          id: uid('at'),
          conceptId: c.id,
          exerciseId: ex.id,
          rung: ex.rung,
          hintMax: ev.hintMax,
          aiAssisted: ev.aiAssisted,
          prediction: '',
          predictionCorrect: null,
          pasted: Boolean(d.pasted),
          passed: ev.passed,
          minutes: Math.round(ex.timeBoxMin * 0.8),
          date,
          notes: d.notes,
          evidenceId: ev.id,
        };
        ev.artifactRef = `attempt:${attempt.id}`;
        built.attempts.push(attempt);
      }
      return ev;
    });
    // a correct prediction attempt on the first exercise, for prediction-accuracy stats
    const first = c.exercises[0];
    if (first?.predictionPrompt) {
      built.attempts.push({
        id: uid('at'),
        conceptId: c.id,
        exerciseId: first.id,
        rung: first.rung,
        hintMax: 0,
        aiAssisted: false,
        prediction: first.expectedOutput?.split(/[.—]/)[0] ?? '',
        predictionCorrect: spec.key !== 'distributed',
        pasted: false,
        passed: true,
        minutes: first.timeBoxMin,
        date: ago(now, Math.max(1, spec.createdDaysAgo - 10)).toISOString(),
        notes: 'Prediction drill.',
        evidenceId: null,
      });
    }
    c = applyEvidenceChronologically(c, evs, built);

    // cards with review history
    spec.cards.forEach((card, i) => {
      let k = createCard({ conceptId: c.id, type: card.type, front: card.front, back: card.back, importance: card.importance }, created);
      if (i < spec.progress.reviewedCards) {
        const start = new Date(created.getTime() + (2 + (i % 6)) * DAY_MS);
        k = simulateReviews(k, start, now, i % 3, i, built.reviewLogs, i % 3 === 0);
      }
      built.cards.push(k);
    });

    for (const j of spec.progress.journal ?? []) {
      built.journal.push({ id: uid('jr'), template: j.template, conceptId: c.id, fields: j.fields, date: ago(now, j.daysAgo).toISOString() });
    }
    byKey.set(spec.key, c);
    built.concepts.push(c);
  }

  // 3) Wire prerequisite / related edges between concepts
  const specs = new Map(DEMO_SPECS.map((s) => [s.key, s]));
  built.concepts = built.concepts.map((c) => {
    const key = [...byKey.entries()].find(([, v]) => v.id === c.id)?.[0];
    const spec = key ? specs.get(key) : undefined;
    if (!spec) return c;
    const prereqIds = spec.prereqKeys.map((k) => byKey.get(k)?.id).filter(Boolean) as string[];
    const relatedIds = spec.relatedKeys.map((k) => byKey.get(k)?.id).filter(Boolean) as string[];
    // link map nodes that correspond to real concepts
    const map = c.knowledgeMap
      ? {
          ...c.knowledgeMap,
          nodes: c.knowledgeMap.nodes.map((n) => {
            const match = built.concepts.find((x) => x.name.toLowerCase() === n.name.toLowerCase() || (n.name === 'Threads & the thread pool' && x.name === n.name));
            return match ? { ...n, expandedConceptId: match.id, known: match.effectiveLevel >= 2 } : n;
          }),
        }
      : null;
    return { ...c, prereqIds, relatedIds, knowledgeMap: map };
  });
  for (const p of PREREQ_DEMOS) {
    const child = byKey.get(p.key)!;
    const parentSpec = DEMO_SPECS.find((s) => s.prereqKeys.includes(p.key));
    const parent = parentSpec ? byKey.get(parentSpec.key) : undefined;
    if (parent) {
      const idx = built.concepts.findIndex((x) => x.id === child.id);
      built.concepts[idx] = { ...built.concepts[idx], parentId: parent.id };
    }
  }

  // 4) A few past sessions
  const http = byKey.get('http')!;
  built.sessions.push(
    {
      id: uid('ss'),
      date: ago(now, 2).toISOString(),
      budgetMin: 60,
      mode: 'new',
      plannedSteps: [
        { id: 'reviews', kind: 'review', title: 'Review due cards', minutes: 8, why: 'Retrieval', href: '/review' },
        { id: `stage-${http.id}-6`, kind: 'stage', title: 'HTTP · Stage 6 Authoritative Study: RFC 9110 §9 closed-book summary', minutes: 45, why: 'Next open stage', conceptId: http.id, stage: 6 },
        { id: 'log', kind: 'log', title: 'Session log', minutes: 3, why: 'Make the next start easy', href: '/journal' },
      ],
      completedSteps: ['reviews', `stage-${http.id}-6`, 'log'],
      notes: 'Methods section done. Next: status codes.',
      endedAt: ago(now, 2).toISOString(),
    },
    {
      id: uid('ss'),
      date: ago(now, 1).toISOString(),
      budgetMin: 30,
      mode: 'revision',
      plannedSteps: [
        { id: 'reviews', kind: 'review', title: 'Review due cards', minutes: 10, why: 'Retrieval', href: '/review' },
        { id: 'interleaved', kind: 'interleaved', title: 'Interleaved set', minutes: 20, why: 'Discrimination', href: '/review?mode=interleaved' },
      ],
      completedSteps: ['reviews'],
      notes: '',
      endedAt: ago(now, 1).toISOString(),
    },
  );
  return built;
}

function teachbackSeed(conceptId: string, date: string, notes: string): Evidence {
  return buildEvidence(
    {
      conceptId,
      type: 'teachback',
      score: 0.8,
      passed: true,
      notesUsed: false,
      rubric: { accuracy: 3, mechanism: 3, completeness: 3, clarity: 4, misconceptions: 3 },
      source: 'seed',
      notes,
      date,
    },
    new Date(date),
  );
}

/** A complete, fresh workspace for a new account: settings, library content and the demo concepts. */
export function seedWorkspace(now: Date, timezone = 'UTC', withDemo = true): Workspace {
  const demo = withDemo
    ? buildDemoWorkspace(now)
    : { concepts: [], evidence: [], cards: [], reviewLogs: [], tasks: [], attempts: [], journal: [], sessions: [] };
  return {
    format: 'utmos-workspace',
    version: 1,
    exportedAt: now.toISOString(),
    settings: defaultSettings(timezone, now),
    ...demo,
    prompts: PROMPTS.map((p) => ({ ...p })),
    tools: DEFAULT_TOOLS.map((t) => ({ ...t })),
    orchestration: DEFAULT_ORCHESTRATION.map((o) => ({ ...o })),
    webhookEvents: [],
  };
}
