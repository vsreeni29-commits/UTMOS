/**
 * Anomaly detector + dashboard metrics.
 * Flags tutorial-hell patterns, resource hopping, overconfidence, decaying retention,
 * stalled concepts and blocking prerequisites — each with a recommended action.
 */
import type { Concept, Level } from '../types';
import { DAY_MS, dayKey, round } from '../util';
import { stageStatusOf } from './lifecycle';
import { calibrationPoints, calibrationSummary } from './mastery';
import type { WorkspaceView } from './recovery';
import { currentRetrievability, retentionRate } from './scheduler';

export type AnomalyKind =
  | 'tutorial-hell'
  | 'resource-hopping'
  | 'overconfidence'
  | 'decaying-retention'
  | 'stalled'
  | 'blocked-prereq'
  | 'unverified-evidence';

export interface Anomaly {
  id: string;
  kind: AnomalyKind;
  conceptId: string | null;
  title: string;
  detail: string;
  action: string;
  href: string;
}

export const STALL_DAYS = 14;
const STUDY_STAGES = [1, 3, 4, 5, 6];
const DOING_TYPES = new Set(['lab', 'implementation', 'debug', 'optimization', 'transfer']);

export function lastEvidenceAt(ws: WorkspaceView, c: Concept): number {
  const ev = ws.evidence.filter((e) => e.conceptId === c.id).map((e) => Date.parse(e.date));
  return ev.length ? Math.max(...ev) : Date.parse(c.createdAt);
}

export function stalledConcepts(ws: WorkspaceView, now: Date): Concept[] {
  return ws.concepts.filter(
    (c) => c.status === 'active' && c.effectiveLevel < c.targetLevel && now.getTime() - lastEvidenceAt(ws, c) >= STALL_DAYS * DAY_MS,
  );
}

export function blockingPrereqs(ws: WorkspaceView): { goal: Concept; prereq: Concept }[] {
  const byId = new Map(ws.concepts.map((c) => [c.id, c]));
  const out: { goal: Concept; prereq: Concept }[] = [];
  for (const goal of ws.concepts.filter((c) => c.status === 'active')) {
    for (const pid of goal.prereqIds) {
      const p = byId.get(pid);
      if (p && p.effectiveLevel < 2) out.push({ goal, prereq: p });
    }
  }
  return out;
}

export function detectAnomalies(ws: WorkspaceView, now: Date): Anomaly[] {
  const out: Anomaly[] = [];
  const active = ws.concepts.filter((c) => c.status === 'active');

  for (const c of active) {
    const studyDone = STUDY_STAGES.filter((s) => stageStatusOf(c, s).state === 'complete').length;
    const doing = ws.evidence.some((e) => e.conceptId === c.id && DOING_TYPES.has(e.type)) || ws.attempts.some((a) => a.conceptId === c.id && a.passed && a.rung >= 3);
    if ((studyDone >= 3 || c.timeInvested >= 240) && !doing) {
      out.push({
        id: `th-${c.id}`,
        kind: 'tutorial-hell',
        conceptId: c.id,
        title: `${c.name}: lots of study, no implementation evidence`,
        detail: `${studyDone} study stage(s) complete${c.timeInvested ? `, ${Math.round(c.timeInvested / 60)} h logged` : ''}, but no lab, implementation or debugging evidence.`,
        action: 'Stop reading. Run one guided experiment (Stage 7) before any more study.',
        href: `/concepts/${c.id}?stage=7`,
      });
    }
    const links = [1, 6].flatMap((s) => stageStatusOf(c, s).artifacts.filter((a) => a.kind === 'link'));
    if (links.length >= 5 && stageStatusOf(c, 6).state !== 'complete') {
      out.push({
        id: `rh-${c.id}`,
        kind: 'resource-hopping',
        conceptId: c.id,
        title: `${c.name}: ${links.length} sources collected, study not finished`,
        detail: 'Collecting sources feels productive but delays retrieval and building.',
        action: 'Pick the single most authoritative source and finish Stage 6 with it.',
        href: `/concepts/${c.id}?stage=6`,
      });
    }
    const reviewCards = ws.cards.filter((k) => k.conceptId === c.id && k.fsrs.state === 'review' && !k.suspended);
    if (reviewCards.length >= 5) {
      const meanR = reviewCards.reduce((s, k) => s + currentRetrievability(k, now), 0) / reviewCards.length;
      if (meanR < 0.7) {
        out.push({
          id: `dr-${c.id}`,
          kind: 'decaying-retention',
          conceptId: c.id,
          title: `${c.name}: predicted recall has dropped to ${Math.round(meanR * 100)}%`,
          detail: 'Cards for this concept are well past their best review time.',
          action: 'Do a short interleaved review for this concept today; pause new cards until it recovers.',
          href: `/review?concept=${c.id}`,
        });
      }
    }
    const pastedOnly = ws.evidence.filter((e) => e.conceptId === c.id && e.type === 'implementation');
    if (pastedOnly.length && pastedOnly.every((e) => e.pasted)) {
      out.push({
        id: `uv-${c.id}`,
        kind: 'unverified-evidence',
        conceptId: c.id,
        title: `${c.name}: implementation evidence contains pasted code`,
        detail: 'Pasted code is recorded as unverified and cannot count toward Level 4+.',
        action: 'Re-implement from a blank file without AI, then record it again.',
        href: `/concepts/${c.id}?stage=8`,
      });
    }
  }

  for (const c of stalledConcepts(ws, now)) {
    out.push({
      id: `st-${c.id}`,
      kind: 'stalled',
      conceptId: c.id,
      title: `${c.name}: no new evidence in ${Math.floor((now.getTime() - lastEvidenceAt(ws, c)) / DAY_MS)} days`,
      detail: 'Stalled concepts quietly decay. Decide: continue, pause, or archive.',
      action: 'Do a 15-minute re-entry: one prediction drill, then decide whether to pause it.',
      href: `/concepts/${c.id}`,
    });
  }

  for (const { goal, prereq } of blockingPrereqs(ws)) {
    out.push({
      id: `bp-${goal.id}-${prereq.id}`,
      kind: 'blocked-prereq',
      conceptId: goal.id,
      title: `${goal.name} is blocked by ${prereq.name} (Level ${prereq.effectiveLevel})`,
      detail: 'Essential prerequisites below Level 2 make the goal concept harder to learn and easier to forget.',
      action: `Bring ${prereq.name} to Level 2 (teach-back without notes) first.`,
      href: `/concepts/${prereq.id}`,
    });
  }

  const cal = calibrationSummary(calibrationPoints(ws.evidence));
  if (cal.verdict === 'overconfident') {
    out.push({
      id: 'overconfidence',
      kind: 'overconfidence',
      conceptId: null,
      title: `Overconfidence: confidence exceeds scores by ${Math.round((cal.gap ?? 0) * 100)} points`,
      detail: `Across your last ${cal.n} rated assessment(s), you predicted higher scores than you achieved.`,
      action: 'Before the next assessment, write down what you expect to get wrong. Add retrieval practice before re-testing.',
      href: '/mastery',
    });
  }

  const rr = retentionRate(ws.reviewLogs, now, 30);
  const n30 = ws.reviewLogs.filter((l) => Date.parse(l.reviewedAt) >= now.getTime() - 30 * DAY_MS).length;
  if (rr != null && n30 >= 20 && rr < ws.settings.targetRetention - 0.1) {
    out.push({
      id: 'retention-global',
      kind: 'decaying-retention',
      conceptId: null,
      title: `Retention rate ${Math.round(rr * 100)}% is below your ${Math.round(ws.settings.targetRetention * 100)}% target`,
      detail: 'Cards are being forgotten more often than the scheduler expects.',
      action: 'Reduce new cards per day, rewrite failing cards in your own words, and review daily for a week.',
      href: '/settings',
    });
  }
  return out;
}

// ---------- Dashboard metrics ----------

export function conceptsByLevel(concepts: Concept[]): number[] {
  const counts = new Array(8).fill(0);
  for (const c of concepts) counts[c.effectiveLevel]++;
  return counts;
}

export function reviewsDueVsCompleted(ws: WorkspaceView, now: Date, days = 30): { day: string; due: number; completed: number }[] {
  const tz = ws.settings.timezone || 'UTC';
  const keys = Array.from({ length: days }, (_, i) => dayKey(new Date(now.getTime() - (days - 1 - i) * DAY_MS), tz));
  const row = new Map(keys.map((k) => [k, { day: k, due: 0, completed: 0 }]));
  for (const l of ws.reviewLogs) {
    const done = row.get(dayKey(l.reviewedAt, tz));
    if (done) done.completed++;
    const d = row.get(dayKey(l.dueAt, tz));
    if (d && l.elapsedDays >= 0.5) d.due++;
  }
  const today = dayKey(now, tz);
  for (const c of ws.cards) {
    if (c.fsrs.state === 'new' || c.suspended) continue;
    const k = dayKey(c.fsrs.due, tz);
    if (k <= today) {
      const r = row.get(k) ?? row.get(keys[0]);
      if (r) r.due++;
    }
  }
  return keys.map((k) => row.get(k)!);
}

export function evidenceThisWeek(ws: WorkspaceView, now: Date): number {
  return ws.evidence.filter((e) => Date.parse(e.date) >= now.getTime() - 7 * DAY_MS && Date.parse(e.date) <= now.getTime()).length;
}

export interface DashboardSummary {
  byLevel: number[];
  retentionRate: number | null;
  calibrationGap: number | null;
  calibrationVerdict: string;
  evidenceThisWeek: number;
  stalled: Concept[];
  blocking: { goal: Concept; prereq: Concept }[];
  dueVsCompleted: { day: string; due: number; completed: number }[];
}

export function dashboardSummary(ws: WorkspaceView, now: Date): DashboardSummary {
  const cal = calibrationSummary(calibrationPoints(ws.evidence));
  const rr = retentionRate(ws.reviewLogs, now, 30);
  return {
    byLevel: conceptsByLevel(ws.concepts),
    retentionRate: rr == null ? null : round(rr, 3),
    calibrationGap: cal.gap,
    calibrationVerdict: cal.verdict,
    evidenceThisWeek: evidenceThisWeek(ws, now),
    stalled: stalledConcepts(ws, now),
    blocking: blockingPrereqs(ws),
    dueVsCompleted: reviewsDueVsCompleted(ws, now),
  };
}

export function levelGap(c: Concept): number {
  return Math.max(0, (c.targetLevel as number) - (c.effectiveLevel as number));
}
export type { Level };
