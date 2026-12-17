/**
 * Browser stand-in for server/src/auth.ts (pages build only). There are no accounts in the
 * browser-only build: the workspace belongs to whoever uses this browser profile.
 * Only RateLimiter is used by the route modules that run in the browser.
 */
export class RateLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}
  check(key: string): { ok: boolean; retryAfterSec: number } {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.reset <= now) {
      this.hits.set(key, { count: 1, reset: now + this.windowMs });
      return { ok: true, retryAfterSec: 0 };
    }
    h.count++;
    return { ok: h.count <= this.max, retryAfterSec: Math.ceil((h.reset - now) / 1000) };
  }
  reset(key: string): void {
    this.hits.delete(key);
  }
}
