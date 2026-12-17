/**
 * Scheduler — FSRS-style adaptive spacing with an SM-2 fallback.
 *
 * FSRS formulas follow the open-source FSRS project (FSRS-5 shape, default weights).
 * The default weights below are the published FSRS-5 defaults at the time of writing:
 * verify against https://github.com/open-spaced-repetition before tuning.
 *
 * UTMOS-specific extensions:
 *  - importance (1..5) shifts the per-card target retention (+/- 0.02 per step from 3),
 *    so important items come back sooner;
 *  - procedural cards (re-implementation drills) get an interval floor and ceiling so they
 *    recur as periodic mini-projects rather than drifting out for years;
 *  - same-day "Again" puts the card back in today's queue (relearning) instead of using
 *    minute-level learning steps.
 */
import type { Card, FsrsState, Rating, ReviewLog, Settings } from '../types';
import { DAY_MS, clamp, dayKey, uid } from '../util';

export const FSRS5_DEFAULT_W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11,
  0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81; // so that R(t = S) = 0.9
const MAX_INTERVAL_DAYS = 3650;
const RELEARN_DELAY_MS = 5 * 60 * 1000;
export const PROCEDURAL_MIN_DAYS = 3;
export const PROCEDURAL_MAX_DAYS = 90;

export const RATING_LABEL: Record<Rating, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

export function retrievability(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0;
  return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / stability, DECAY);
}

/** Interval (days) at which predicted recall falls to `r`. */
export function intervalForRetention(stability: number, r: number): number {
  return (stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
}

export function initStability(g: Rating, w = FSRS5_DEFAULT_W): number {
  return Math.max(w[g - 1], 0.1);
}
export function initDifficulty(g: Rating, w = FSRS5_DEFAULT_W): number {
  return clamp(w[4] - Math.exp(w[5] * (g - 1)) + 1, 1, 10);
}
export function nextDifficulty(d: number, g: Rating, w = FSRS5_DEFAULT_W): number {
  const delta = -w[6] * (g - 3);
  const damped = d + (delta * (10 - d)) / 9;
  const reverted = w[7] * initDifficulty(4, w) + (1 - w[7]) * damped;
  return clamp(reverted, 1, 10);
}
export function recallStability(d: number, s: number, r: number, g: Rating, w = FSRS5_DEFAULT_W): number {
  const hard = g === 2 ? w[15] : 1;
  const easy = g === 4 ? w[16] : 1;
  return s * (1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) * hard * easy);
}
export function forgetStability(d: number, s: number, r: number, w = FSRS5_DEFAULT_W): number {
  const sf = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r));
  return Math.max(0.1, Math.min(sf, s));
}
export function shortTermStability(s: number, g: Rating, w = FSRS5_DEFAULT_W): number {
  return Math.max(0.1, s * Math.exp(w[17] * (g - 3 + w[18])));
}

/** Per-card target retention: base retention shifted by importance. */
export function targetRetentionFor(base: number, importance: number): number {
  return clamp(base + (clamp(importance, 1, 5) - 3) * 0.02, 0.7, 0.97);
}

export function newFsrsState(now: Date): FsrsState {
  return {
    stability: 0,
    difficulty: 0,
    due: now.toISOString(),
    lastReview: null,
    reps: 0,
    lapses: 0,
    state: 'new',
    ease: 2.5,
    intervalDays: 0,
  };
}

export interface ScheduleOptions {
  targetRetention: number;
  scheduler: 'fsrs' | 'sm2';
  timezone?: string;
}

export interface ScheduleResult {
  fsrs: FsrsState;
  intervalDays: number; // 0 => back in today's queue
  retrievability: number;
}

function clampInterval(card: Pick<Card, 'procedural'>, days: number): number {
  let d = clamp(days, 1, MAX_INTERVAL_DAYS);
  if (card.procedural) d = clamp(d, PROCEDURAL_MIN_DAYS, PROCEDURAL_MAX_DAYS);
  return Math.round(d);
}

function scheduleFsrs(card: Card, g: Rating, now: Date, opts: ScheduleOptions): ScheduleResult {
  const st = card.fsrs;
  const r0 = targetRetentionFor(opts.targetRetention, card.importance);
  const elapsed = st.lastReview ? Math.max(0, (now.getTime() - Date.parse(st.lastReview)) / DAY_MS) : 0;
  const tz = opts.timezone ?? 'UTC';
  const sameDay = st.lastReview ? dayKey(st.lastReview, tz) === dayKey(now, tz) : false;

  let s: number;
  let d: number;
  let r = 1;
  let lapses = st.lapses;
  if (st.state === 'new' || st.stability <= 0) {
    s = initStability(g);
    d = initDifficulty(g);
  } else if (sameDay) {
    r = retrievability(elapsed, st.stability);
    s = shortTermStability(st.stability, g);
    d = nextDifficulty(st.difficulty, g);
  } else {
    r = retrievability(elapsed, st.stability);
    d = nextDifficulty(st.difficulty, g);
    if (g === 1) {
      s = forgetStability(st.difficulty, st.stability, r);
      lapses += 1;
    } else {
      s = recallStability(st.difficulty, st.stability, r, g);
    }
  }

  if (g === 1) {
    return {
      fsrs: {
        ...st,
        stability: s,
        difficulty: d,
        lastReview: now.toISOString(),
        due: new Date(now.getTime() + RELEARN_DELAY_MS).toISOString(),
        reps: st.reps + 1,
        lapses,
        state: st.state === 'new' ? 'learning' : 'relearning',
      },
      intervalDays: 0,
      retrievability: r,
    };
  }

  const ivl = (stab: number) => clampInterval(card, intervalForRetention(stab, r0));
  let interval = ivl(s);
  // Keep Hard <= Good < Easy ordering using the alternative stabilities.
  if (g === 2 || g === 4) {
    const goodS = st.state === 'new' || st.stability <= 0 ? initStability(3) : sameDay ? shortTermStability(st.stability, 3) : recallStability(st.difficulty, st.stability, r, 3);
    const goodIvl = ivl(goodS);
    if (g === 2) interval = Math.min(interval, goodIvl);
    if (g === 4) interval = Math.max(interval, goodIvl + 1);
  }
  interval = clampInterval(card, interval);
  return {
    fsrs: {
      ...st,
      stability: s,
      difficulty: d,
      lastReview: now.toISOString(),
      due: new Date(now.getTime() + interval * DAY_MS).toISOString(),
      reps: st.reps + 1,
      lapses,
      state: 'review',
      intervalDays: interval,
    },
    intervalDays: interval,
    retrievability: r,
  };
}

/** SM-2 (SuperMemo 2) — documented fallback. Ratings map to quality 1/3/4/5. */
function scheduleSm2(card: Card, g: Rating, now: Date): ScheduleResult {
  const st = card.fsrs;
  const q = ({ 1: 1, 2: 3, 3: 4, 4: 5 } as const)[g];
  let ease = st.ease ?? 2.5;
  let interval = st.intervalDays ?? 0;
  let reps = st.reps;
  let lapses = st.lapses;
  if (q < 3) {
    reps = 0;
    lapses += st.state === 'new' ? 0 : 1;
    ease = Math.max(1.3, ease - 0.2);
    return {
      fsrs: {
        ...st,
        ease,
        intervalDays: 0,
        reps: reps,
        lapses,
        lastReview: now.toISOString(),
        due: new Date(now.getTime() + RELEARN_DELAY_MS).toISOString(),
        state: st.state === 'new' ? 'learning' : 'relearning',
      },
      intervalDays: 0,
      retrievability: 1,
    };
  }
  ease = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  reps += 1;
  if (reps === 1) interval = q === 5 ? 4 : 1;
  else if (reps === 2) interval = q === 5 ? 8 : 6;
  else interval = Math.round(Math.max(1, interval) * ease * (q === 3 ? 0.8 : q === 5 ? 1.3 : 1));
  interval = clampInterval(card, interval);
  return {
    fsrs: {
      ...st,
      ease,
      intervalDays: interval,
      reps,
      lapses,
      lastReview: now.toISOString(),
      due: new Date(now.getTime() + interval * DAY_MS).toISOString(),
      state: 'review',
    },
    intervalDays: interval,
    retrievability: 1,
  };
}

export function scheduleCard(card: Card, rating: Rating, now: Date, opts: ScheduleOptions): ScheduleResult {
  return opts.scheduler === 'sm2' ? scheduleSm2(card, rating, now) : scheduleFsrs(card, rating, now, opts);
}

/** Interval preview for the four rating buttons. */
export function previewIntervals(card: Card, now: Date, opts: ScheduleOptions): Record<Rating, number> {
  return {
    1: scheduleCard(card, 1, now, opts).intervalDays,
    2: scheduleCard(card, 2, now, opts).intervalDays,
    3: scheduleCard(card, 3, now, opts).intervalDays,
    4: scheduleCard(card, 4, now, opts).intervalDays,
  };
}

export function formatInterval(days: number): string {
  if (days <= 0) return '<10m';
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

export function reviewCard(
  card: Card,
  rating: Rating,
  now: Date,
  opts: ScheduleOptions,
): { card: Card; log: ReviewLog } {
  const res = scheduleCard(card, rating, now, opts);
  const elapsed = card.fsrs.lastReview ? (now.getTime() - Date.parse(card.fsrs.lastReview)) / DAY_MS : 0;
  const log: ReviewLog = {
    id: uid('rl'),
    cardId: card.id,
    conceptId: card.conceptId,
    rating,
    reviewedAt: now.toISOString(),
    dueAt: card.fsrs.due,
    elapsedDays: Math.round(elapsed * 1000) / 1000,
    scheduledDays: res.intervalDays,
    retrievability: Math.round(res.retrievability * 1000) / 1000,
  };
  return { card: { ...card, fsrs: res.fsrs }, log };
}

/** Current predicted recall for a card (1 for new cards). */
export function currentRetrievability(card: Card, now: Date): number {
  if (card.fsrs.state === 'new' || !card.fsrs.lastReview || card.fsrs.stability <= 0) return 1;
  return retrievability((now.getTime() - Date.parse(card.fsrs.lastReview)) / DAY_MS, card.fsrs.stability);
}

export interface QueueOptions {
  timezone: string;
  maxReviews: number;
  maxNew: number;
  reviewedTodayCount?: number;
  newTodayCount?: number;
  conceptIds?: string[];
}

export function isDue(card: Card, now: Date, tz: string): boolean {
  if (card.suspended) return false;
  return dayKey(card.fsrs.due, tz) <= dayKey(now, tz);
}

/**
 * Review queue: due cards ordered by due *day*, then importance (high first), then exact due time.
 * New cards are capped separately. The total is capped by the daily maximum.
 */
export function buildQueue(cards: Card[], now: Date, opts: QueueOptions): Card[] {
  const tz = opts.timezone;
  const scoped = opts.conceptIds ? cards.filter((c) => opts.conceptIds!.includes(c.conceptId)) : cards;
  const due = scoped.filter((c) => isDue(c, now, tz));
  const reviews = due.filter((c) => c.fsrs.state !== 'new');
  const fresh = due.filter((c) => c.fsrs.state === 'new');
  const order = (a: Card, b: Card) => {
    const da = dayKey(a.fsrs.due, tz);
    const db = dayKey(b.fsrs.due, tz);
    if (da !== db) return da < db ? -1 : 1;
    if (a.importance !== b.importance) return b.importance - a.importance;
    return Date.parse(a.fsrs.due) - Date.parse(b.fsrs.due);
  };
  reviews.sort(order);
  fresh.sort(order);
  const newCap = Math.max(0, opts.maxNew - (opts.newTodayCount ?? 0));
  const all = [...reviews, ...fresh.slice(0, newCap)];
  const cap = Math.max(0, opts.maxReviews - (opts.reviewedTodayCount ?? 0));
  return all.slice(0, cap);
}

/** Interleave a queue round-robin across concepts (mixed-topic practice). */
export function interleave(cards: Card[]): Card[] {
  const groups = new Map<string, Card[]>();
  for (const c of cards) {
    const g = groups.get(c.conceptId) ?? [];
    g.push(c);
    groups.set(c.conceptId, g);
  }
  const lists = [...groups.values()];
  const out: Card[] = [];
  let i = 0;
  while (out.length < cards.length) {
    const l = lists[i % lists.length];
    if (l.length) out.push(l.shift()!);
    i++;
  }
  return out;
}

export function settingsToScheduleOptions(s: Settings): ScheduleOptions {
  return { targetRetention: s.targetRetention, scheduler: s.scheduler, timezone: s.timezone };
}

/** Share of non-new reviews recalled (rating >= 2) within a window. */
export function retentionRate(logs: ReviewLog[], now: Date, windowDays = 30): number | null {
  const from = now.getTime() - windowDays * DAY_MS;
  const relevant = logs.filter((l) => Date.parse(l.reviewedAt) >= from && l.elapsedDays >= 0.5);
  if (!relevant.length) return null;
  return relevant.filter((l) => l.rating >= 2).length / relevant.length;
}
