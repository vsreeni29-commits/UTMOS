/**
 * Domain actions — pure functions that apply a learner action to the workspace and return
 * what changed. The server persists the result; tests exercise the rules directly.
 */
import { stageDef } from '../content/stages';
import type {
  Artifact,
  Assessment,
  Card,
  CardType,
  Concept,
  ErrorType,
  Evidence,
  EvidenceType,
  Level,
  StageId,
  Task,
} from '../types';
import { DAY_MS, uid } from '../util';
import type { DecompositionOutput } from '../validation';
import { buildKnowledgeMap, canExpand, createConcept, scoreDiagnostic } from './decomposition';
import { isAssistedHint } from './hints';
import { canComplete, canEnter, nextStage, routeForError, stageStatusOf, type GateContext } from './lifecycle';
import { DELAYED_CHECK_DAYS, TEACHBACK_RUBRIC, applyLevelUpdate } from './mastery';
import { newFsrsState } from './scheduler';

export class RuleError extends Error {
  constructor(
    message: string,
    public reasons: string[] = [],
  ) {
    super(message);
  }
}

function withStage(concept: Concept, stage: StageId, patch: Partial<ReturnType<typeof stageStatusOf>>): Concept {
  const st = stageStatusOf(concept, stage);
  return { ...concept, stageStatus: { ...concept.stageStatus, [String(stage)]: { ...st, ...patch } } };
}

// ---------- Stages ----------

export function startStage(concept: Concept, stage: StageId, now: Date): Concept {
  const entry = canEnter(concept, stage);
  if (!entry.ok) throw new RuleError(`Stage ${stage} (${stageDef(stage).name}) is locked.`, entry.reasons);
  const st = stageStatusOf(concept, stage);
  const c = withStage(concept, stage, { state: st.state === 'complete' ? 'complete' : 'in_progress', startedAt: st.startedAt ?? now.toISOString() });
  return { ...c, currentStage: stage };
}

export function setChecklistItem(concept: Concept, stage: StageId, index: number, value: boolean, now: Date): Concept {
  const st = stageStatusOf(concept, stage);
  const c = withStage(concept, stage, {
    checklist: { ...st.checklist, [String(index)]: value },
    state: st.state === 'not_started' ? 'in_progress' : st.state,
    startedAt: st.startedAt ?? now.toISOString(),
  });
  return c;
}

export function addArtifact(concept: Concept, stage: StageId, artifact: Omit<Artifact, 'id' | 'createdAt'>, now: Date): Concept {
  const st = stageStatusOf(concept, stage);
  const a: Artifact = { ...artifact, id: uid('ar'), createdAt: now.toISOString() };
  return withStage(concept, stage, {
    artifacts: [...st.artifacts, a],
    state: st.state === 'not_started' ? 'in_progress' : st.state,
    startedAt: st.startedAt ?? now.toISOString(),
  });
}

export function removeArtifact(concept: Concept, stage: StageId, artifactId: string): Concept {
  const st = stageStatusOf(concept, stage);
  return withStage(concept, stage, { artifacts: st.artifacts.filter((a) => a.id !== artifactId) });
}

export function completeStage(concept: Concept, stage: StageId, ctx: GateContext, now: Date): Concept {
  const gate = canComplete(concept, stage, ctx);
  if (!gate.ok) throw new RuleError(`Stage ${stage} (${stageDef(stage).name}) can't be completed yet.`, gate.reasons);
  const c = withStage(concept, stage, { state: 'complete', completedAt: now.toISOString(), reopenedReason: null });
  return { ...c, currentStage: nextStage(c) };
}

export function reopenStage(concept: Concept, stage: StageId, reason: string): Concept {
  const c = withStage(concept, stage, { state: 'in_progress', completedAt: null, reopenedReason: reason });
  return { ...c, currentStage: stage };
}

// ---------- Diagnostic & decomposition ----------

export function takeDiagnostic(concept: Concept, answers: Record<string, number>, now: Date): Concept {
  const result = scoreDiagnostic(concept.diagnosticQuestions, answers, now);
  let c: Concept = {
    ...concept,
    diagnostic: result,
    gaps: [...new Set([...concept.gaps, ...result.weakPrereqs.map((p) => `Weak prerequisite: ${p}`)])],
  };
  c = withStage(c, 0, { state: 'complete', startedAt: stageStatusOf(c, 0).startedAt ?? now.toISOString(), completedAt: now.toISOString() });
  return { ...c, currentStage: result.startStage };
}

export function importDecomposition(concept: Concept, out: DecompositionOutput, all: Concept[], now: Date): Concept {
  const map = buildKnowledgeMap(out, all.filter((c) => c.id !== concept.id), now);
  return {
    ...concept,
    knowledgeMap: map,
    misconceptions: [...new Set([...concept.misconceptions, ...out.misconceptions])],
  };
}

export function expandNode(parent: Concept, nodeId: string, now: Date): { parent: Concept; child: Concept } {
  const map = parent.knowledgeMap;
  const node = map?.nodes.find((n) => n.id === nodeId);
  if (!map || !node) throw new RuleError('Node not found.');
  const can = canExpand(node);
  if (!can.ok) throw new RuleError(can.reason, [can.reason]);
  const child = createConcept(
    {
      name: node.name,
      domain: parent.domain,
      conceptType: parent.conceptType,
      familiarity: 0,
      intendedUse: parent.intendedUse,
      targetLevel: 2,
      importance: node.essential ? Math.max(3, parent.importance) : 2,
      objective: node.objectives[0] ?? `Understand ${node.name} well enough to support ${parent.name}.`,
      parentId: parent.id,
    },
    now,
  );
  const isPrereq = node.dimension === 'prerequisites' || map.edges.some((e) => e.from === node.id && e.type === 'prereq');
  const nodes = map.nodes.map((n) => (n.id === nodeId ? { ...n, expandedConceptId: child.id } : n));
  return {
    parent: {
      ...parent,
      knowledgeMap: { ...map, nodes },
      prereqIds: isPrereq ? [...new Set([...parent.prereqIds, child.id])] : parent.prereqIds,
      relatedIds: isPrereq ? parent.relatedIds : [...new Set([...parent.relatedIds, child.id])],
    },
    child,
  };
}

// ---------- Evidence ----------

export interface EvidenceInput {
  conceptId: string;
  type: EvidenceType;
  level?: Level;
  score: number;
  rubric?: Record<string, number>;
  hintMax?: number;
  aiAssisted?: boolean;
  confidenceBefore?: number | null;
  passed?: boolean;
  pasted?: boolean;
  notesUsed?: boolean;
  passesOwnTests?: boolean;
  withinTimeBox?: boolean;
  improvementPct?: number | null;
  alternativesConsidered?: number;
  checksLevel?: Level | null;
  delayDays?: number | null;
  artifactRef?: string | null;
  source?: Evidence['source'];
  errorTypes?: ErrorType[];
  notes?: string;
  date?: string;
}

const DEFAULT_LEVEL: Record<EvidenceType, Level> = {
  quiz: 1,
  teachback: 2,
  lab: 3,
  implementation: 4,
  debug: 5,
  optimization: 5,
  adr: 6,
  transfer: 7,
  retention: 7,
};

/** Normalise evidence: hint ≥ H4 always means AI-assisted. Pasted code is unverified. */
export function buildEvidence(input: EvidenceInput, now: Date): Evidence {
  const hintMax = Math.max(0, Math.min(5, Math.round(input.hintMax ?? 0)));
  return {
    id: uid('ev'),
    conceptId: input.conceptId,
    level: input.level ?? DEFAULT_LEVEL[input.type],
    type: input.type,
    artifactRef: input.artifactRef ?? null,
    score: Math.max(0, Math.min(1, input.score)),
    rubric: input.rubric ?? {},
    hintMax,
    aiAssisted: Boolean(input.aiAssisted) || isAssistedHint(hintMax),
    confidenceBefore: input.confidenceBefore ?? null,
    date: input.date ?? now.toISOString(),
    passed: input.passed ?? input.score >= 0.5,
    pasted: input.pasted ?? false,
    notesUsed: input.notesUsed ?? false,
    passesOwnTests: input.passesOwnTests ?? false,
    withinTimeBox: input.withinTimeBox ?? false,
    improvementPct: input.improvementPct ?? null,
    alternativesConsidered: input.alternativesConsidered ?? 0,
    checksLevel: input.checksLevel ?? null,
    delayDays: input.delayDays ?? null,
    source: input.source ?? 'manual',
    errorTypes: input.errorTypes ?? [],
    notes: input.notes ?? '',
  };
}

export interface EvidenceOutcome {
  concept: Concept;
  evidence: Evidence;
  tasks: Task[]; // new or updated tasks
  levelChanged: boolean;
}

function delayedCheckTask(concept: Concept, level: Level, now: Date, evidenceId: string | null, days = DELAYED_CHECK_DAYS): Task {
  return {
    id: uid('tk'),
    conceptId: concept.id,
    kind: 'delayed-check',
    title: `${days}-day delayed check: ${concept.name} (Level ${level})`,
    detail: `Answer closed-book, without notes or AI. Re-verifies Level ${level}.`,
    due: new Date(now.getTime() + days * DAY_MS).toISOString(),
    doneAt: null,
    createdAt: now.toISOString(),
    stage: 12,
    checksLevel: level,
    sourceEvidenceId: evidenceId,
  };
}

/**
 * Record evidence, recompute the level, and schedule follow-ups:
 *  - a new level ≥ 2 schedules a 30-day delayed check (one open check per concept);
 *  - a failed delayed check lowers the effective level and creates a remediation task.
 */
export function recordEvidence(
  concept: Concept,
  allEvidence: Evidence[],
  openTasks: Task[],
  ev: Evidence,
  now: Date,
): EvidenceOutcome {
  const evidence = [...allEvidence.filter((e) => e.conceptId === concept.id), ev];
  const { concept: updated, changed, event } = applyLevelUpdate(concept, evidence, now, ev);
  const tasks: Task[] = [];
  const openCheck = openTasks.find((t) => t.conceptId === concept.id && t.kind === 'delayed-check' && !t.doneAt);
  if (changed && event?.kind !== 'decay' && updated.effectiveLevel >= 2) {
    if (openCheck) tasks.push({ ...openCheck, checksLevel: Math.max(openCheck.checksLevel ?? 0, updated.effectiveLevel) as Level, title: openCheck.title.replace(/Level \d/, `Level ${Math.max(openCheck.checksLevel ?? 0, updated.effectiveLevel)}`) });
    else tasks.push(delayedCheckTask(updated, updated.effectiveLevel, now, ev.id));
  }
  let out = updated;
  if (ev.type === 'retention' && !ev.passed) {
    const stage = routeForError('retention');
    out = reopenStage(out, stage, 'Delayed retention check failed.');
    tasks.push({
      id: uid('tk'),
      conceptId: concept.id,
      kind: 'remediation',
      title: `Remediate ${concept.name}: rebuild retention (Stage ${stage})`,
      detail: `The delayed check for Level ${ev.checksLevel ?? concept.effectiveLevel} failed. Re-study the weak items, review the concept's cards daily, then retake the check.`,
      due: now.toISOString(),
      doneAt: null,
      createdAt: now.toISOString(),
      stage,
      checksLevel: ev.checksLevel ?? null,
      sourceEvidenceId: ev.id,
    });
    tasks.push(delayedCheckTask(out, (ev.checksLevel ?? concept.effectiveLevel) as Level, now, ev.id, 7));
  }
  return { concept: out, evidence: ev, tasks, levelChanged: changed };
}

/** Delayed check (retention evidence) for an open delayed-check task. */
export function delayedCheckEvidence(task: Task, concept: Concept, passed: boolean, score: number, now: Date, sourceDate?: string): Evidence {
  const since = Date.parse(sourceDate ?? task.createdAt);
  const delayDays = Math.max(0, Math.floor((now.getTime() - since) / DAY_MS));
  return buildEvidence(
    {
      conceptId: concept.id,
      type: 'retention',
      level: 7,
      score,
      passed,
      checksLevel: (task.checksLevel ?? concept.effectiveLevel) as Level,
      delayDays,
      source: 'delayed-check',
      artifactRef: `task:${task.id}`,
      notes: passed ? 'Delayed check passed.' : 'Delayed check failed.',
    },
    now,
  );
}

// ---------- Assessment ----------

export interface AssessmentOutcome {
  evidence: Evidence;
  score: number;
  passed: boolean;
  wrong: { questionId: string; errorType: ErrorType }[];
  routes: { errorType: ErrorType; stage: StageId }[];
  concept: Concept;
  tasks: Task[];
}

export function submitAssessment(
  concept: Concept,
  assessment: Assessment,
  answers: Record<string, number>,
  confidenceBefore: number,
  now: Date,
): AssessmentOutcome {
  if (!(confidenceBefore >= 1 && confidenceBefore <= 5)) throw new RuleError('Rate your confidence (1–5) before the assessment.');
  const wrong = assessment.questions.filter((q) => answers[q.id] !== q.correctIndex).map((q) => ({ questionId: q.id, errorType: q.errorType }));
  const score = assessment.questions.length ? (assessment.questions.length - wrong.length) / assessment.questions.length : 0;
  const passed = score >= assessment.passMark;
  const types = [...new Set(wrong.map((w) => w.errorType))];
  const evidence = buildEvidence(
    {
      conceptId: concept.id,
      type: 'quiz',
      level: 1,
      score,
      passed,
      confidenceBefore,
      source: 'assessment',
      errorTypes: types,
      artifactRef: `assessment:${assessment.id}`,
      notes: `${assessment.title}: ${Math.round(score * 100)}%`,
    },
    now,
  );
  const routes = passed ? [] : types.map((t) => ({ errorType: t, stage: routeForError(t) }));
  let c = concept;
  const tasks: Task[] = [];
  for (const r of routes) {
    c = reopenStage(c, r.stage, `Assessment ${r.errorType} errors.`);
    const count = wrong.filter((w) => w.errorType === r.errorType).length;
    tasks.push({
      id: uid('tk'),
      conceptId: concept.id,
      kind: 'remediation',
      title: `Revisit Stage ${r.stage} (${stageDef(r.stage).name}) for ${concept.name}`,
      detail: `${count} ${r.errorType} error(s) in the assessment. ${
        r.errorType === 'conceptual'
          ? 'Rebuild the causal chain from first principles.'
          : r.errorType === 'implementation'
            ? 'Run a guided experiment that targets the failing behaviour.'
            : 'Review the concept’s cards daily and reconstruct the key diagram.'
      }`,
      due: now.toISOString(),
      doneAt: null,
      createdAt: now.toISOString(),
      stage: r.stage,
      sourceEvidenceId: evidence.id,
    });
  }
  if (routes.length) c = { ...c, currentStage: routes.map((r) => r.stage).sort((a, b) => a - b)[0] };
  return { evidence, score, passed, wrong, routes, concept: c, tasks };
}

// ---------- Teach-back ----------

export interface TeachbackInput {
  conceptId: string;
  text: string;
  recordingUrl?: string | null;
  notesUsed: boolean;
  rubric: Record<(typeof TEACHBACK_RUBRIC)[number], number>;
  aiScored?: boolean;
  confidenceBefore?: number | null;
  pasted?: boolean;
}

export function teachbackEvidence(input: TeachbackInput, now: Date): Evidence {
  const vals = TEACHBACK_RUBRIC.map((k) => Math.max(0, Math.min(4, input.rubric[k] ?? 0)));
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return buildEvidence(
    {
      conceptId: input.conceptId,
      type: 'teachback',
      level: 2,
      score: mean / 4,
      rubric: Object.fromEntries(TEACHBACK_RUBRIC.map((k, i) => [k, vals[i]])),
      notesUsed: input.notesUsed,
      passed: mean >= 3 && !input.notesUsed,
      pasted: input.pasted ?? false,
      confidenceBefore: input.confidenceBefore ?? null,
      source: 'teachback',
      notes: input.aiScored ? 'Scored by AI examiner after the attempt.' : 'Self-scored on the rubric.',
    },
    now,
  );
}

// ---------- Cards ----------

export interface CardInput {
  conceptId: string;
  type: CardType;
  front: string;
  back: string;
  importance?: number;
  procedural?: boolean;
  aiGenerated?: boolean;
  tags?: string[];
}

export function createCard(input: CardInput, now: Date): Card {
  return {
    id: uid('cd'),
    conceptId: input.conceptId,
    type: input.type,
    front: input.front.trim(),
    back: input.back.trim(),
    importance: Math.max(1, Math.min(5, Math.round(input.importance ?? 3))),
    fsrs: newFsrsState(now),
    createdAt: now.toISOString(),
    procedural: input.procedural ?? input.type === 'implement',
    suspended: false,
    tags: input.tags ?? [],
    aiGenerated: input.aiGenerated ?? false,
  };
}
