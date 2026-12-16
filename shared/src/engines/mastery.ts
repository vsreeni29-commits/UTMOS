/**
 * Mastery engine — maps recorded evidence to a mastery level.
 * Principle: evidence over activity. Time invested never moves a level.
 * Levels are cumulative (mastery learning): level N requires the evidence for 1..N.
 */
import type { Concept, Evidence, Level, LevelEvent } from '../types';
import { DAY_MS, round } from '../util';

export interface LevelInfo {
  level: Level;
  name: string;
  evidence: string;
}

export const LEVELS: LevelInfo[] = [
  { level: 0, name: 'Unfamiliar', evidence: '—' },
  { level: 1, name: 'Recognize', evidence: 'Recognition quiz ≥ 80%' },
  { level: 2, name: 'Explain', evidence: 'Teach-back without notes, scored ≥ 3/4 on the rubric' },
  { level: 3, name: 'Apply with guidance', evidence: 'Guided lab completed with highest hint ≤ H3' },
  { level: 4, name: 'Implement independently', evidence: "AI-free implementation that passes the learner's own tests" },
  { level: 5, name: 'Debug & optimize', evidence: 'An injected fault diagnosed within its time box, plus a measured improvement' },
  { level: 6, name: 'Design & evaluate', evidence: 'Architecture decision record with alternatives and trade-offs, reviewed against a rubric' },
  {
    level: 7,
    name: 'Transfer, teach, innovate',
    evidence: 'Unfamiliar-scenario solution and a delayed retention check passed ≥ 30 days later',
  },
];

export const RUBRIC_DIMENSIONS = [
  'conceptual',
  'mechanistic',
  'visual reasoning',
  'implementation',
  'independent problem-solving',
  'debugging',
  'retention',
  'transfer',
  'performance',
  'security awareness',
  'architectural judgment',
  'explanation',
] as const;
export type RubricDimension = (typeof RUBRIC_DIMENSIONS)[number];

export const TEACHBACK_RUBRIC = ['accuracy', 'mechanism', 'completeness', 'clarity', 'misconceptions'] as const;

export const DELAYED_CHECK_DAYS = 30;

/** Why a piece of evidence cannot count toward levels >= 4 (null when it can). */
export function independenceProblem(e: Evidence): string | null {
  if (e.aiAssisted) return e.hintMax >= 4 ? `AI-assisted (reached hint H${e.hintMax})` : 'marked AI-assisted';
  if (e.hintMax >= 4) return `reached hint H${e.hintMax} (assisted)`;
  if (e.pasted) return 'contains pasted code (unverified)';
  return null;
}

type Check = { ok: boolean; reasons: string[] };

function requirementFor(level: Level, ev: Evidence[]): Check {
  const of = (t: Evidence['type']) => ev.filter((e) => e.type === t);
  const reasons: string[] = [];
  const describeExcluded = (list: Evidence[], label: string) => {
    for (const e of list) {
      const p = independenceProblem(e);
      if (p) reasons.push(`A ${label} record from ${e.date.slice(0, 10)} is excluded: ${p}.`);
    }
  };
  switch (level) {
    case 0:
      return { ok: true, reasons };
    case 1: {
      const q = of('quiz');
      if (q.some((e) => e.score >= 0.8)) return { ok: true, reasons };
      reasons.push(
        q.length
          ? `Best recognition quiz score is ${Math.round(Math.max(...q.map((e) => e.score)) * 100)}% — needs ≥ 80%.`
          : 'No recognition quiz recorded yet (needs ≥ 80%).',
      );
      return { ok: false, reasons };
    }
    case 2: {
      const t = of('teachback');
      if (t.some((e) => !e.notesUsed && e.score >= 0.75)) return { ok: true, reasons };
      if (!t.length) reasons.push('No teach-back recorded yet.');
      for (const e of t) {
        if (e.notesUsed) reasons.push(`Teach-back on ${e.date.slice(0, 10)} used notes — must be done without notes.`);
        else if (e.score < 0.75) reasons.push(`Teach-back on ${e.date.slice(0, 10)} scored ${round(e.score * 4, 1)}/4 — needs ≥ 3/4.`);
      }
      return { ok: false, reasons };
    }
    case 3: {
      const l = of('lab').concat(of('implementation'));
      if (l.some((e) => e.passed && e.hintMax <= 3)) return { ok: true, reasons };
      if (!l.length) reasons.push('No guided lab recorded yet.');
      for (const e of l) {
        if (!e.passed) reasons.push(`Lab on ${e.date.slice(0, 10)} did not pass.`);
        else if (e.hintMax > 3) reasons.push(`Lab on ${e.date.slice(0, 10)} used hint H${e.hintMax} — needs ≤ H3.`);
      }
      return { ok: false, reasons };
    }
    case 4: {
      const impl = of('implementation');
      if (impl.some((e) => e.passed && e.passesOwnTests && !independenceProblem(e))) return { ok: true, reasons };
      if (!impl.length) reasons.push('No AI-free implementation evidence recorded. Level 4 needs an implementation done without AI, passing your own tests.');
      describeExcluded(impl, 'implementation');
      for (const e of impl) {
        if (!independenceProblem(e) && !(e.passed && e.passesOwnTests))
          reasons.push(`Implementation on ${e.date.slice(0, 10)} did not pass your own tests.`);
      }
      if (impl.length && reasons.length === 0) reasons.push('No qualifying AI-free implementation record.');
      return { ok: false, reasons };
    }
    case 5: {
      const dbg = of('debug');
      const opt = of('optimization');
      const dOk = dbg.some((e) => e.passed && e.withinTimeBox && !independenceProblem(e));
      const oOk = opt.some((e) => (e.improvementPct ?? 0) > 0 && !independenceProblem(e));
      if (dOk && oOk) return { ok: true, reasons };
      if (!dOk) {
        reasons.push(dbg.length ? 'No injected fault diagnosed unaided within its time box.' : 'No debugging evidence recorded (injected fault, diagnosed within the time box).');
        describeExcluded(dbg, 'debugging');
      }
      if (!oOk) {
        reasons.push(opt.length ? 'No measured, positive improvement recorded.' : 'No optimization evidence with a measured improvement.');
        describeExcluded(opt, 'optimization');
      }
      return { ok: false, reasons };
    }
    case 6: {
      const adr = of('adr');
      if (adr.some((e) => e.score >= 0.75 && (e.alternativesConsidered ?? 0) >= 2 && !independenceProblem(e)))
        return { ok: true, reasons };
      if (!adr.length) reasons.push('No architecture decision record reviewed against the rubric.');
      for (const e of adr) {
        const p = independenceProblem(e);
        if (p) reasons.push(`ADR on ${e.date.slice(0, 10)} excluded: ${p}.`);
        else if ((e.alternativesConsidered ?? 0) < 2) reasons.push(`ADR on ${e.date.slice(0, 10)} compares fewer than 2 alternatives.`);
        else if (e.score < 0.75) reasons.push(`ADR on ${e.date.slice(0, 10)} scored ${round(e.score * 4, 1)}/4 — needs ≥ 3/4.`);
      }
      return { ok: false, reasons };
    }
    case 7: {
      const tr = of('transfer');
      const ret = of('retention');
      const tOk = tr.some((e) => e.passed && !independenceProblem(e));
      const rOk = ret.some((e) => e.passed && (e.delayDays ?? 0) >= DELAYED_CHECK_DAYS);
      if (tOk && rOk) return { ok: true, reasons };
      if (!tOk) {
        reasons.push('No unaided solution to an unfamiliar scenario recorded.');
        describeExcluded(tr, 'transfer');
      }
      if (!rOk) reasons.push(`No delayed retention check passed ≥ ${DELAYED_CHECK_DAYS} days after the evidence it re-verifies.`);
      return { ok: false, reasons };
    }
  }
}

/** Highest level whose evidence (and every level below it) is present. Ignores retention decay. */
export function earnedLevel(evidence: Evidence[]): Level {
  let lvl: Level = 0;
  for (let l = 1 as Level; l <= 7; l = (l + 1) as Level) {
    if (!requirementFor(l, evidence).ok) break;
    lvl = l;
  }
  return lvl;
}

export interface LevelClaimResult {
  ok: boolean;
  level: Level;
  earned: Level;
  reasons: string[];
  missingLevels: Level[];
}

/** Explain whether a level can be marked, and if not, exactly what evidence is missing. */
export function checkLevelClaim(evidence: Evidence[], level: Level): LevelClaimResult {
  const missing: Level[] = [];
  const reasons: string[] = [];
  for (let l = 1 as Level; l <= level; l = (l + 1) as Level) {
    const r = requirementFor(l, evidence);
    if (!r.ok) {
      missing.push(l);
      reasons.push(`Level ${l} (${LEVELS[l].name}): ${LEVELS[l].evidence}.`, ...r.reasons.map((x) => `  • ${x}`));
    }
  }
  return { ok: missing.length === 0, level, earned: earnedLevel(evidence), reasons, missingLevels: missing };
}

export interface EffectiveLevel {
  earned: Level;
  effective: Level;
  decayedBy: Evidence | null; // the failed delayed check that is lowering the level
}

/**
 * Effective level = earned level, capped by the most recent failed delayed retention check
 * unless it was followed by a passing check or fresh qualifying evidence for the checked level.
 */
export function effectiveLevel(evidence: Evidence[]): EffectiveLevel {
  const earned = earnedLevel(evidence);
  const failed = evidence
    .filter((e) => e.type === 'retention' && !e.passed)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
  if (!failed) return { earned, effective: earned, decayedBy: null };
  const checked = (failed.checksLevel ?? earned) as Level;
  const after = evidence.filter((e) => Date.parse(e.date) > Date.parse(failed.date));
  const restored =
    after.some((e) => e.type === 'retention' && e.passed) ||
    (checked >= 1 && requirementFor(checked, after).ok);
  if (restored) return { earned, effective: earned, decayedBy: null };
  const cap = Math.max(0, checked - 1) as Level;
  return { earned, effective: Math.min(earned, cap) as Level, decayedBy: failed };
}

/** Recompute a concept's level and append history events for any change. History is never erased. */
export function applyLevelUpdate(
  concept: Concept,
  evidence: Evidence[],
  now: Date,
  trigger?: Evidence | null,
): { concept: Concept; changed: boolean; event: LevelEvent | null } {
  const mine = evidence.filter((e) => e.conceptId === concept.id);
  const { earned, effective, decayedBy } = effectiveLevel(mine);
  if (effective === concept.effectiveLevel) return { concept, changed: false, event: null };
  const up = effective > concept.effectiveLevel;
  const event: LevelEvent = {
    at: now.toISOString(),
    kind: up ? (concept.levelHistory.some((h) => h.kind === 'decay') && trigger?.type === 'retention' ? 'restore' : 'unlock') : 'decay',
    level: earned,
    effectiveLevel: effective,
    reason: up
      ? `Evidence unlocked level ${effective} (${LEVELS[effective].name})${trigger ? ` via ${trigger.type}` : ''}.`
      : decayedBy
        ? `Delayed retention check on ${decayedBy.date.slice(0, 10)} failed — effective level lowered to ${effective}; remediation scheduled.`
        : `Evidence removed — effective level now ${effective}.`,
    evidenceId: trigger?.id ?? decayedBy?.id ?? null,
  };
  return {
    concept: { ...concept, effectiveLevel: effective, levelHistory: [...concept.levelHistory, event] },
    changed: true,
    event,
  };
}

// ---------- Calibration (confidence vs competence) ----------

export interface CalibrationPoint {
  evidenceId: string;
  conceptId: string;
  date: string;
  confidence: number; // 1..5
  expected: number; // 0..1
  actual: number; // 0..1
}

export function calibrationPoints(evidence: Evidence[]): CalibrationPoint[] {
  return evidence
    .filter((e) => e.confidenceBefore != null)
    .map((e) => ({
      evidenceId: e.id,
      conceptId: e.conceptId,
      date: e.date,
      confidence: e.confidenceBefore!,
      expected: (e.confidenceBefore! - 1) / 4,
      actual: e.score,
    }))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

export interface CalibrationSummary {
  n: number;
  gap: number | null; // mean(expected - actual); positive => overconfident
  verdict: 'overconfident' | 'underconfident' | 'calibrated' | 'insufficient';
}

export function calibrationSummary(points: CalibrationPoint[], recent = 10): CalibrationSummary {
  const pts = points.slice(-recent);
  if (!pts.length) return { n: 0, gap: null, verdict: 'insufficient' };
  const gap = pts.reduce((s, p) => s + (p.expected - p.actual), 0) / pts.length;
  const verdict = gap >= 0.2 ? 'overconfident' : gap <= -0.2 ? 'underconfident' : 'calibrated';
  return { n: pts.length, gap: round(gap, 3), verdict };
}

// ---------- Rubric profile ----------

export type RubricProfile = Record<RubricDimension, { score: number | null; evidenceId: string | null; date: string | null }>;

export function rubricProfile(evidence: Evidence[]): RubricProfile {
  const profile = Object.fromEntries(
    RUBRIC_DIMENSIONS.map((d) => [d, { score: null, evidenceId: null, date: null }]),
  ) as RubricProfile;
  const sorted = [...evidence].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const set = (dim: RubricDimension, score: number, e: Evidence) => {
    profile[dim] = { score: round(Math.max(0, Math.min(4, score)), 1), evidenceId: e.id, date: e.date };
  };
  for (const e of sorted) {
    if (independenceProblem(e) && e.type !== 'quiz' && e.type !== 'teachback') continue;
    const s4 = e.score * 4;
    switch (e.type) {
      case 'quiz':
        set('conceptual', s4, e);
        break;
      case 'teachback': {
        const r = e.rubric;
        if (r.accuracy != null || r.misconceptions != null)
          set('conceptual', ((r.accuracy ?? s4) + (r.misconceptions ?? s4)) / 2, e);
        set('mechanistic', r.mechanism ?? s4, e);
        set('explanation', ((r.completeness ?? s4) + (r.clarity ?? s4)) / 2, e);
        break;
      }
      case 'lab':
        set('implementation', e.passed ? Math.min(3, 4 - e.hintMax * 0.5) : 1, e);
        break;
      case 'implementation':
        set('implementation', e.passed ? 4 - e.hintMax * 0.25 : 1.5, e);
        set('independent problem-solving', e.passed ? 4 - e.hintMax * 0.5 : 1, e);
        break;
      case 'debug':
        set('debugging', e.passed ? (e.withinTimeBox ? 4 : 3) : 1, e);
        break;
      case 'optimization':
        set('performance', (e.improvementPct ?? 0) > 0 ? Math.min(4, 2 + (e.improvementPct ?? 0) / 25) : 1, e);
        break;
      case 'adr':
        set('architectural judgment', s4, e);
        break;
      case 'transfer':
        set('transfer', e.passed ? Math.max(3, s4) : 1, e);
        break;
      case 'retention':
        set('retention', e.passed ? 4 : 1, e);
        break;
    }
    for (const [k, v] of Object.entries(e.rubric)) {
      if ((RUBRIC_DIMENSIONS as readonly string[]).includes(k)) set(k as RubricDimension, v, e);
    }
  }
  return profile;
}

/** Evidence counted toward each level (for the evidence ledger). */
export function evidenceCountsFor(e: Evidence): { counts: boolean; note: string } {
  const p = independenceProblem(e);
  if (p && e.level >= 4) return { counts: false, note: `Excluded from Level 4+: ${p}` };
  if (p) return { counts: true, note: `Counts below Level 4 only (${p})` };
  return { counts: true, note: 'Counts as independent evidence' };
}

export function daysSince(dateIso: string, now: Date): number {
  return (now.getTime() - Date.parse(dateIso)) / DAY_MS;
}
