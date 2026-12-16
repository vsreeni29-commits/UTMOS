/**
 * Lifecycle gate engine — holds each stage's entry and exit rules and blocks completion
 * without the required artifact or check. The lifecycle is iterative: learners may loop
 * back, and failed assessments re-open the stage matching the error type.
 */
import { ERROR_ROUTE, STAGES, stageDef, type CheckId } from '../content/stages';
import type { Card, Concept, ErrorType, Evidence, OrchestrationRow, ReviewLog, Settings, StageId, StageStatus } from '../types';
import { STAGE_IDS } from '../types';
import { independenceProblem } from './mastery';

export function emptyStageStatus(): StageStatus {
  return { state: 'not_started', startedAt: null, completedAt: null, checklist: {}, artifacts: [], notes: '', reopenedReason: null };
}

export function initialStageStatus(): Record<string, StageStatus> {
  return Object.fromEntries(STAGE_IDS.map((s) => [String(s), emptyStageStatus()]));
}

export function stageStatusOf(concept: Concept, stage: number): StageStatus {
  return concept.stageStatus[String(stage)] ?? emptyStageStatus();
}

export interface GateContext {
  evidence: Evidence[];
  cards: Card[];
  reviewLogs: ReviewLog[];
}

export interface GateResult {
  ok: boolean;
  reasons: string[];
}

export function checkPasses(check: CheckId, concept: Concept, ctx: GateContext): GateResult {
  const ev = ctx.evidence.filter((e) => e.conceptId === concept.id);
  switch (check) {
    case 'diagnostic-taken':
      return concept.diagnostic
        ? { ok: true, reasons: [] }
        : { ok: false, reasons: ['Take the diagnostic first — its result sets your starting depth.'] };
    case 'map-has-essential': {
      const n = concept.knowledgeMap?.nodes.filter((x) => x.essential).length ?? 0;
      return n > 0
        ? { ok: true, reasons: [] }
        : { ok: false, reasons: ['No knowledge map with essential nodes yet. Paste a validated decomposition JSON or add nodes by hand.'] };
    }
    case 'ai-free-implementation': {
      const impl = ev.filter((e) => e.type === 'implementation');
      if (impl.some((e) => e.passed && e.passesOwnTests && !independenceProblem(e))) return { ok: true, reasons: [] };
      const reasons = ['Record an implementation done without AI, without pasted code, that passes your own tests.'];
      for (const e of impl) {
        const p = independenceProblem(e);
        if (p) reasons.push(`Existing implementation record (${e.date.slice(0, 10)}) doesn't qualify: ${p}.`);
      }
      return { ok: false, reasons };
    }
    case 'teachback-recorded':
      return ev.some((e) => e.type === 'teachback')
        ? { ok: true, reasons: [] }
        : { ok: false, reasons: ['Record a teach-back with rubric scores.'] };
    case 'assessment-taken':
      return ev.some((e) => e.type === 'quiz' && e.source === 'assessment' && e.confidenceBefore != null)
        ? { ok: true, reasons: [] }
        : { ok: false, reasons: ['Take the assessment (with a confidence rating) to complete this stage.'] };
    case 'cards-reviewed': {
      const cards = ctx.cards.filter((c) => c.conceptId === concept.id);
      const reviewed = ctx.reviewLogs.some((l) => l.conceptId === concept.id);
      const reasons: string[] = [];
      if (cards.length < 5) reasons.push(`Only ${cards.length} card(s) for this concept — create at least 5.`);
      if (!reviewed) reasons.push('Review at least one card for this concept.');
      return { ok: reasons.length === 0, reasons };
    }
    case 'transfer-evidence':
      return ev.some((e) => e.type === 'transfer' && e.passed)
        ? { ok: true, reasons: [] }
        : { ok: false, reasons: ['Record transfer evidence (an unfamiliar-scenario solution).'] };
  }
}

/** Entry gate: hard requirements block; soft ones only warn. */
export function canEnter(concept: Concept, stage: StageId): GateResult & { hard: boolean } {
  const def = stageDef(stage);
  const missing = def.entry.requires.filter((s) => stageStatusOf(concept, s).state !== 'complete');
  if (!missing.length) return { ok: true, hard: def.entry.hard, reasons: [] };
  const reasons = missing.map((s) => `Stage ${s} (${stageDef(s).name}) is not complete.`);
  return { ok: !def.entry.hard, hard: def.entry.hard, reasons };
}

/** Exit gate: the stage cannot be completed without its artifact or check. */
export function canComplete(concept: Concept, stage: StageId, ctx: GateContext): GateResult {
  const def = stageDef(stage);
  const entry = canEnter(concept, stage);
  const reasons: string[] = [];
  if (!entry.ok) reasons.push(...entry.reasons.map((r) => `Entry requirement: ${r}`));
  const st = stageStatusOf(concept, stage);
  const hasArtifact = st.artifacts.some((a) => def.artifact.kinds.includes(a.kind));
  const check = def.exit.check ? checkPasses(def.exit.check, concept, ctx) : { ok: false, reasons: [] };
  if (def.exit.mode === 'artifact' && !hasArtifact)
    reasons.push(`Attach the required artifact: ${def.artifact.description}`);
  if (def.exit.mode === 'check' && !check.ok) reasons.push(...check.reasons);
  if (def.exit.mode === 'artifact-or-check' && !hasArtifact && !check.ok)
    reasons.push(`Attach ${def.artifact.kinds.join(' or ')} — or: ${check.reasons.join(' ')}`);
  return { ok: reasons.length === 0, reasons };
}

export function routeForError(t: ErrorType): StageId {
  return ERROR_ROUTE[t];
}

/** First stage that is not complete (respecting order), used for "next best action". */
export function nextStage(concept: Concept): StageId {
  for (const s of STAGE_IDS) if (stageStatusOf(concept, s).state !== 'complete') return s;
  return 13;
}

export function completedStages(concept: Concept): StageId[] {
  return STAGE_IDS.filter((s) => stageStatusOf(concept, s).state === 'complete');
}

export interface AiPolicy {
  allowed: OrchestrationRow['aiAllowed'];
  locked: boolean; // AI visually locked for this stage under current strictness
  label: string;
  explanation: string;
}

export function aiPolicy(stage: StageId, settings: Pick<Settings, 'aiStrictness'>, row?: OrchestrationRow): AiPolicy {
  const allowed = row?.aiAllowed ?? (stage === 8 ? 'no' : 'yes');
  const strict = settings.aiStrictness;
  let locked = false;
  if (strict === 'strict' && (stage === 8 || stage === 11)) locked = true;
  if (strict === 'balanced' && stage === 8) locked = true;
  if (allowed === 'no') locked = strict !== 'exploratory' || stage === 8;
  const label = locked
    ? 'AI-free (locked)'
    : ({
        yes: 'AI allowed',
        verify: 'AI allowed — verify output',
        'hints-only': 'AI: hints only',
        no: 'No AI',
        limited: 'AI: limited (H1–H3)',
        'after-attempt': 'AI after your attempt',
        'practical-no': 'AI-free practical task',
        'generation-only': 'AI: card generation only',
      } as const)[allowed];
  const explanation = locked
    ? strict === 'strict'
      ? 'Strict mode: this stage measures independent competence, so AI prompts are locked.'
      : 'This stage measures independent competence. Work without AI; evidence produced with AI is tagged assisted and does not count for Level 4+.'
    : strict === 'exploratory'
      ? 'Exploratory mode: AI is available, but any AI-assisted work is tagged and excluded from Level 4+ evidence.'
      : 'Use AI in the role shown. Verify its output before relying on it.';
  return { allowed, locked, label, explanation };
}

export function stageProgress(concept: Concept): { complete: number; total: number } {
  return { complete: completedStages(concept).length, total: STAGES.length };
}
