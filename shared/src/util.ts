import type { Settings } from './types';

export const DAY_MS = 86_400_000;

export function uid(prefix = ''): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  const id = g.crypto?.randomUUID
    ? g.crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
  return prefix ? `${prefix}_${id.slice(0, 8)}${id.slice(9, 13)}` : id;
}

/** The app clock. `clockOffsetDays` exists so a learner (or a test) can simulate time passing. */
export function nowFrom(settings: Pick<Settings, 'clockOffsetDays'> | null | undefined, real = Date.now()): Date {
  return new Date(real + (settings?.clockOffsetDays ?? 0) * DAY_MS);
}

export function addDays(d: Date | string, days: number): Date {
  return new Date(new Date(d).getTime() + days * DAY_MS);
}

export function daysBetween(a: Date | string, b: Date | string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / DAY_MS;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
/** Calendar day ("YYYY-MM-DD") of an instant in a time zone. */
export function dayKey(d: Date | string, tz = 'UTC'): string {
  let f = fmtCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch {
      f = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
    }
    fmtCache.set(tz, f);
  }
  return f.format(new Date(d));
}

/** Whole calendar days from a to b in a time zone (b later => positive). */
export function calendarDaysBetween(a: Date | string, b: Date | string, tz = 'UTC'): number {
  const ka = Date.parse(dayKey(a, tz) + 'T00:00:00Z');
  const kb = Date.parse(dayKey(b, tz) + 'T00:00:00Z');
  return Math.round((kb - ka) / DAY_MS);
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function round(n: number, digits = 2): number {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (m, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : m,
  );
}

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
