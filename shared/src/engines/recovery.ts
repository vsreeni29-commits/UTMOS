/**
 * Recovery protocol — what happens when the learner returns after missed days.
 * Caps the backlog at a sustainable daily load, prioritises important and soon-to-be-forgotten
 * items, offers a short re-entry session and spreads the rest over several days.
 * It never shows the raw overdue total: only days and a per-day load.
 */
import type { Card, PlanStep, Workspace } from '../types';
import { DAY_MS, addDays, calendarDaysBetween, clamp, dayKey } from '../util';
import { currentRetrievability, isDue } from './scheduler';

export const RECOVERY_THRESHOLD_DAYS = 2;

export type WorkspaceView = Pick<
  Workspace,
  'settings' | 'concepts' | 'cards' | 'evidence' | 'reviewLogs' | 'tasks' | 'sessions' | 'attempts' | 'journal'
>;

export interface RecoveryPlan {
  active: boolean;
  gapDays: number;
  dailyCap: number;
  spreadDays: number;
  schedule: { day: string; load: number }[];
  todayCardIds: string[];
  reentry: PlanStep[];
  message: string;
}

export function sustainableDailyCap(budgetMin: number, maxReviewsPerDay: number): number {
  return clamp(Math.round(budgetMin * 0.4), 10, Math.max(10, maxReviewsPerDay));
}

/** Priority = importance weight × forgetting risk (1 − predicted recall). */
export function recoveryPriority(card: Card, now: Date): number {
  const risk = 1 - currentRetrievability(card, now);
  return (0.5 + card.importance / 5) * (0.05 + risk);
}

export function prioritizeBacklog(cards: Card[], now: Date, tz: string): Card[] {
  return cards
    .filter((c) => c.fsrs.state !== 'new' && isDue(c, now, tz))
    .sort((a, b) => recoveryPriority(b, now) - recoveryPriority(a, now));
}

export function computeRecovery(ws: WorkspaceView, now: Date): RecoveryPlan {
  const s = ws.settings;
  const tz = s.timezone || 'UTC';
  const last = s.lastActiveAt;
  const gapDays = last ? calendarDaysBetween(last, now, tz) : 0;
  const cap = sustainableDailyCap(s.dailyBudgetMin, s.maxReviewsPerDay);
  const backlog = prioritizeBacklog(ws.cards, now, tz);
  const dismissed = s.recoveryDismissedAt && last && Date.parse(s.recoveryDismissedAt) > Date.parse(last);
  const active = gapDays >= RECOVERY_THRESHOLD_DAYS && !dismissed;
  const spreadDays = Math.max(1, Math.ceil(backlog.length / cap));
  const schedule = Array.from({ length: spreadDays }, (_, i) => ({
    day: dayKey(addDays(now, i), tz),
    load: Math.min(cap, backlog.length - i * cap),
  }));
  const reentryCount = Math.min(cap, 10);
  const todayCardIds = backlog.slice(0, cap).map((c) => c.id);
  const topConcept = backlog[0]
    ? ws.concepts.find((c) => c.id === backlog[0].conceptId)
    : ws.concepts.filter((c) => c.status === 'active').sort((a, b) => b.importance - a.importance)[0];
  const reentry: PlanStep[] = [
    {
      id: 'reentry-reviews',
      kind: 'reentry',
      title: backlog.length
        ? `Review the ${Math.min(reentryCount, backlog.length)} highest-priority cards`
        : 'Warm-up: one prediction drill',
      minutes: backlog.length ? Math.max(3, Math.ceil(Math.min(reentryCount, backlog.length) * 0.5)) : 5,
      why: 'Important items closest to being forgotten come first.',
      href: '/review?mode=recovery',
    },
    {
      id: 'reentry-win',
      kind: 'diagram',
      title: topConcept ? `Easy win: sketch ${topConcept.name} from memory, then compare` : 'Easy win: re-read your last session log',
      minutes: 5,
      why: 'A small success rebuilds momentum after a break.',
      conceptId: topConcept?.id ?? null,
      href: topConcept ? `/concepts/${topConcept.id}` : '/journal',
    },
    {
      id: 'reentry-plan',
      kind: 'log',
      title: 'Write one implementation intention: “When <time/place>, I will <first step>.”',
      minutes: 2,
      why: 'Implementation intentions make the next session more likely to happen.',
      href: '/journal?template=session-log',
    },
  ];
  const message = active
    ? `Welcome back. Today is a short re-entry session. Remaining reviews are spread over ${spreadDays} day${
        spreadDays === 1 ? '' : 's'
      } at up to ${cap} a day — a sustainable load, prioritised by importance and forgetting risk.`
    : '';
  return { active, gapDays, dailyCap: cap, spreadDays, schedule, todayCardIds, reentry, message };
}

/**
 * Apply the spread: cards beyond today's cap get due dates on the following days, in priority order.
 * Returns only the cards whose due date changed.
 */
export function applyRecoverySpread(ws: WorkspaceView, now: Date): Card[] {
  const tz = ws.settings.timezone || 'UTC';
  const cap = sustainableDailyCap(ws.settings.dailyBudgetMin, ws.settings.maxReviewsPerDay);
  const backlog = prioritizeBacklog(ws.cards, now, tz);
  const changed: Card[] = [];
  backlog.forEach((card, i) => {
    const dayOffset = Math.floor(i / cap);
    if (dayOffset === 0) return;
    const due = new Date(now.getTime() + dayOffset * DAY_MS);
    changed.push({ ...card, fsrs: { ...card.fsrs, due: due.toISOString() } });
  });
  return changed;
}
