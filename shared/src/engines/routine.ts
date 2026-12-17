/**
 * Routine generator — time budget × mode → an ordered session plan.
 *  15 min: due reviews only, or one prediction drill.
 *  30 min: reviews + one focused activity.
 *  60 min: reviews (≤ 15) + one stage of new learning or implementation + a 3-minute log.
 *  90–120 min: add an experiment or debugging block and an end-of-session teach-back.
 */
import { stageDef } from '../content/stages';
import type { Card, Concept, PlanStep, SessionMode, StageId, Task } from '../types';
import { dayKey } from '../util';
import { stageStatusOf } from './lifecycle';
import { computeRecovery, type RecoveryPlan, type WorkspaceView } from './recovery';
import { buildQueue } from './scheduler';

export const BUDGETS = [15, 30, 60, 90, 120] as const;

export const MODE_INFO: Record<SessionMode, { label: string; description: string; stages: StageId[] }> = {
  new: { label: 'New Learning', description: 'Advance through discovery, mapping, intuition, principles, visualization and study.', stages: [0, 1, 2, 3, 4, 5, 6] },
  implementation: { label: 'Implementation', description: 'Experiments, independent implementation, debugging and ladder exercises.', stages: [7, 8, 9] },
  revision: { label: 'Revision', description: 'Spaced retrieval, interleaved sets and diagram reconstruction.', stages: [12] },
  assessment: { label: 'Assessment', description: 'Teach-backs, assessments and delayed retention checks.', stages: [10, 11] },
};

const SECONDS_PER_REVIEW = 30;

export function reviewMinutes(n: number): number {
  return Math.max(3, Math.ceil((n * SECONDS_PER_REVIEW) / 60));
}

export function dueTasks(tasks: Task[], now: Date, tz: string): Task[] {
  return tasks
    .filter((t) => !t.doneAt && dayKey(t.due, tz) <= dayKey(now, tz))
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
}

/** Concept to focus on: open remediation first, then the largest importance-weighted gap to target. */
export function pickFocusConcept(ws: WorkspaceView, now: Date): Concept | null {
  const active = ws.concepts.filter((c) => c.status === 'active');
  if (!active.length) return null;
  const tz = ws.settings.timezone || 'UTC';
  const remediation = dueTasks(ws.tasks, now, tz).find((t) => t.kind === 'remediation' && t.conceptId);
  if (remediation) {
    const c = active.find((x) => x.id === remediation.conceptId);
    if (c) return c;
  }
  const lastTouch = (c: Concept) => {
    const ev = ws.evidence.filter((e) => e.conceptId === c.id).map((e) => Date.parse(e.date));
    const at = ws.attempts.filter((a) => a.conceptId === c.id).map((a) => Date.parse(a.date));
    return Math.max(Date.parse(c.createdAt), ...ev, ...at);
  };
  return [...active].sort((a, b) => {
    const ga = (a.targetLevel - a.effectiveLevel) * a.importance;
    const gb = (b.targetLevel - b.effectiveLevel) * b.importance;
    if (gb !== ga) return gb - ga;
    return lastTouch(b) - lastTouch(a);
  })[0];
}

export function nextStageInRange(concept: Concept, range: StageId[]): StageId | null {
  for (const s of range) if (stageStatusOf(concept, s).state !== 'complete') return s;
  return null;
}

function firstOpenActivity(concept: Concept, stage: StageId): string {
  const plan = concept.stagePlans[String(stage)];
  const acts = plan?.activities?.length ? plan.activities : stageDef(stage).activities;
  const done = stageStatusOf(concept, stage).checklist;
  const open = acts.find((_, i) => !done[String(i)]);
  return (open ?? acts[0] ?? stageDef(stage).objective).replace(/\{\{concept\}\}/g, concept.name);
}

function stageStep(concept: Concept, stage: StageId, minutes: number, why: string): PlanStep {
  const def = stageDef(stage);
  return {
    id: `stage-${concept.id}-${stage}`,
    kind: stage === 7 ? 'experiment' : stage === 9 ? 'debug' : stage === 10 ? 'teachback' : stage === 11 ? 'assessment' : 'stage',
    title: `${concept.name} · Stage ${stage} ${def.name}: ${firstOpenActivity(concept, stage)}`,
    minutes,
    why,
    conceptId: concept.id,
    stage,
    href: `/concepts/${concept.id}?stage=${stage}`,
  };
}

export interface PlanInput {
  ws: WorkspaceView;
  now: Date;
  budgetMin: number;
  mode: SessionMode;
}

export interface Plan {
  steps: PlanStep[];
  nextBest: PlanStep | null;
  recovery: RecoveryPlan;
  focusConceptId: string | null;
  dueCount: number;
  totalMinutes: number;
}

function focusActivity(ws: WorkspaceView, now: Date, focus: Concept | null, mode: SessionMode, minutes: number, due: Card[]): PlanStep | null {
  const tz = ws.settings.timezone || 'UTC';
  if (mode === 'revision') {
    const concepts = new Set(ws.cards.filter((c) => c.fsrs.state !== 'new').map((c) => c.conceptId));
    return {
      id: 'interleaved',
      kind: 'interleaved',
      title: `Interleaved retrieval set across ${Math.max(1, concepts.size)} concept${concepts.size === 1 ? '' : 's'} + one diagram reconstruction`,
      minutes,
      why: 'Mixing topics forces you to choose the right idea, not just recall it.',
      href: '/review?mode=interleaved',
    };
  }
  if (mode === 'assessment') {
    const check = dueTasks(ws.tasks, now, tz).find((t) => t.kind === 'delayed-check');
    if (check) {
      return {
        id: `task-${check.id}`,
        kind: 'delayed-check',
        title: check.title,
        minutes: Math.min(minutes, 15),
        why: 'Delayed checks verify that mastery lasted — not just that it happened.',
        conceptId: check.conceptId,
        taskId: check.id,
        href: check.conceptId ? `/concepts/${check.conceptId}?tab=mastery` : '/mastery',
      };
    }
  }
  if (!focus) return null;
  const remediation = dueTasks(ws.tasks, now, tz).find((t) => t.kind === 'remediation' && t.conceptId === focus.id);
  if (remediation && remediation.stage != null) {
    return { ...stageStep(focus, remediation.stage, minutes, remediation.detail), id: `task-${remediation.id}`, kind: 'remediation', taskId: remediation.id, title: `${remediation.title}` };
  }
  if (mode === 'implementation') {
    const s = nextStageInRange(focus, MODE_INFO.implementation.stages);
    if (s != null) return stageStep(focus, s, minutes, 'Implementation evidence is what moves a level, not reading.');
    const ex = focus.exercises.find((e) => !ws.attempts.some((a) => a.exerciseId === e.id && a.passed));
    if (ex)
      return {
        id: `exercise-${ex.id}`,
        kind: 'exercise',
        title: `${focus.name} · Practice: ${ex.title}`,
        minutes,
        why: 'Climb the practice ladder; support fades as you rise.',
        conceptId: focus.id,
        href: `/concepts/${focus.id}?tab=practice&exercise=${ex.id}`,
      };
  }
  const range = MODE_INFO[mode].stages;
  const s = nextStageInRange(focus, range) ?? nextStageInRange(focus, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  if (s == null) return null;
  return stageStep(focus, s, minutes, mode === 'assessment' ? 'Assessment turns study into evidence.' : 'The next open stage for your highest-priority concept.');
  void due;
}

/**
 * Today's review queue as every screen should count it: daily limits apply, minus what was
 * already reviewed today, and after a break the recovery cap replaces the normal limit.
 */
export function todaysQueue(ws: WorkspaceView, now: Date, recovery = computeRecovery(ws, now)): Card[] {
  const s = ws.settings;
  const tz = s.timezone || 'UTC';
  const reviewedToday = ws.reviewLogs.filter((l) => dayKey(l.reviewedAt, tz) === dayKey(now, tz)).length;
  return buildQueue(ws.cards, now, {
    timezone: tz,
    maxReviews: recovery.active ? recovery.dailyCap : s.maxReviewsPerDay,
    maxNew: s.newCardsPerDay,
    reviewedTodayCount: reviewedToday,
  });
}

export function generatePlan({ ws, now, budgetMin, mode }: PlanInput): Plan {
  const s = ws.settings;
  const tz = s.timezone || 'UTC';
  const recovery = computeRecovery(ws, now);
  const due = todaysQueue(ws, now, recovery);
  const focus = pickFocusConcept(ws, now);
  const steps: PlanStep[] = [];
  const reviewStep = (capMin: number): PlanStep | null => {
    if (!due.length) return null;
    const n = Math.min(due.length, Math.floor((capMin * 60) / SECONDS_PER_REVIEW));
    return {
      id: 'reviews',
      kind: 'review',
      title: `Review ${n} due card${n === 1 ? '' : 's'}`,
      minutes: reviewMinutes(n),
      why: 'Retrieval at the right moment is the cheapest way to keep what you learned.',
      href: '/review',
    };
  };

  if (recovery.active) {
    steps.push(...recovery.reentry);
  } else if (budgetMin <= 15) {
    const r = reviewStep(15);
    if (r) steps.push(r);
    else if (focus) {
      const ex = focus.exercises.find((e) => e.predictionPrompt);
      steps.push({
        id: 'prediction',
        kind: 'prediction',
        title: ex ? `${focus.name} · Prediction drill: ${ex.title}` : `${focus.name} · Predict one behaviour, then verify it`,
        minutes: 15,
        why: 'Committing to a prediction exposes gaps faster than rereading.',
        conceptId: focus.id,
        href: ex ? `/concepts/${focus.id}?tab=practice&exercise=${ex.id}` : `/concepts/${focus.id}?stage=7`,
      });
    }
  } else {
    const revCap = budgetMin <= 30 ? 10 : 15;
    const r = reviewStep(revCap);
    if (r) steps.push(r);
    const used = r?.minutes ?? 0;
    const logMin = budgetMin >= 60 ? 3 : 0;
    const blockMin = budgetMin >= 120 ? 30 : budgetMin >= 90 ? 20 : 0;
    const teachMin = budgetMin >= 120 ? 10 : budgetMin >= 90 ? 7 : 0;
    const focusMin = Math.max(10, budgetMin - used - logMin - blockMin - teachMin);
    const f = focusActivity(ws, now, focus, mode, focusMin, due);
    if (f) steps.push(f);
    if (blockMin && focus) {
      const debugBlock = mode === 'implementation' || stageStatusOf(focus, 8).state === 'complete';
      steps.push({
        id: debugBlock ? 'debug-block' : 'experiment-block',
        kind: debugBlock ? 'debug' : 'experiment',
        title: debugBlock
          ? `${focus.name} · Debugging block: inject one fault and diagnose it within ${blockMin - 5} min`
          : `${focus.name} · Experiment block: hypothesis → prediction → run → explain`,
        minutes: blockMin,
        why: debugBlock ? 'Debugging unaided under a time box is Level 5 evidence.' : 'Prediction-first experiments correct your mental model.',
        conceptId: focus.id,
        stage: debugBlock ? 9 : 7,
        href: `/concepts/${focus.id}?stage=${debugBlock ? 9 : 7}`,
      });
    }
    if (teachMin && focus) {
      steps.push({
        id: 'teachback',
        kind: 'teachback',
        title: `${focus.name} · End-of-session teach-back: explain today’s idea without notes`,
        minutes: teachMin,
        why: 'Explaining without notes reveals what you actually retained.',
        conceptId: focus.id,
        stage: 10,
        href: `/concepts/${focus.id}?stage=10`,
      });
    }
    if (logMin) {
      steps.push({
        id: 'log',
        kind: 'log',
        title: 'Session log: what you did, what surprised you, the next first step',
        minutes: logMin,
        why: 'A 3-minute log makes the next session start faster.',
        href: '/journal?template=session-log',
      });
    }
  }

  return {
    steps,
    nextBest: nextBestAction(ws, now, steps, due),
    recovery,
    focusConceptId: focus?.id ?? null,
    dueCount: due.length,
    totalMinutes: steps.reduce((a, b) => a + b.minutes, 0),
  };
}

/** The single most valuable concrete action right now. */
export function nextBestAction(ws: WorkspaceView, now: Date, steps: PlanStep[], due: Card[]): PlanStep | null {
  const tz = ws.settings.timezone || 'UTC';
  const tasks = dueTasks(ws.tasks, now, tz);
  const check = tasks.find((t) => t.kind === 'delayed-check');
  if (check)
    return {
      id: `nba-${check.id}`,
      kind: 'delayed-check',
      title: `${check.title} (10 min)`,
      minutes: 10,
      why: 'A delayed check is due — it confirms the level still holds.',
      conceptId: check.conceptId,
      taskId: check.id,
      href: check.conceptId ? `/concepts/${check.conceptId}?tab=mastery` : '/mastery',
    };
  const diagram = due.find((c) => c.type === 'diagram');
  if (diagram) {
    const concept = ws.concepts.find((c) => c.id === diagram.conceptId);
    return {
      id: `nba-card-${diagram.id}`,
      kind: 'diagram',
      title: `Reconstruct the ${diagram.front.replace(/^(draw|reconstruct|sketch)\s+(the\s+)?/i, '').replace(/[.?]$/, '')} diagram from memory (5 min)`,
      minutes: 5,
      why: `${concept?.name ?? 'A concept'} diagram card is due — rebuild it before reviewing the rest.`,
      conceptId: diagram.conceptId,
      href: `/review?card=${diagram.id}`,
    };
  }
  return steps[0] ?? null;
}
