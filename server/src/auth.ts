/**
 * Email + password accounts with server-side sessions.
 * - Passwords hashed with bcrypt.
 * - The session token lives only in an httpOnly, SameSite=Lax cookie; the database stores its SHA-256.
 * - Login/registration attempts are rate-limited per IP and per email.
 * - Mutating requests must be JSON and, when the browser sends Origin, same-origin (CSRF defence).
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import type { Db } from './db/index';
import { HttpError } from './http';

export const SESSION_COOKIE = 'utmos_sid';
const SESSION_DAYS = 30;

export interface AuthedRequest extends Request {
  userId: string;
  userEmail: string;
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function hashPassword(pw: string): Promise<string> {
  const rounds = Number(process.env.UTMOS_BCRYPT_ROUNDS ?? 11);
  return bcrypt.hash(pw, rounds);
}

export function verifyPassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash);
}

export async function createSession(db: Db, userId: string): Promise<{ token: string; expires: Date }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.query('insert into auth_sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [sha256(token), userId, expires.toISOString()]);
  return { token, expires };
}

export async function destroySession(db: Db, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.query('delete from auth_sessions where token_hash = $1', [sha256(token)]);
}

export function setSessionCookie(res: Response, token: string, expires: Date): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.UTMOS_INSECURE_COOKIE !== '1',
    expires,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function requireUser(db: Db) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (!token) throw new HttpError(401, 'Sign in to continue.');
    const { rows } = await db.query<{ user_id: string; email: string }>(
      `select s.user_id, u.email from auth_sessions s join users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now()`,
      [sha256(token)],
    );
    if (!rows[0]) throw new HttpError(401, 'Your session has expired. Sign in again.');
    (req as AuthedRequest).userId = rows[0].user_id;
    (req as AuthedRequest).userEmail = rows[0].email;
    next();
  };
}

/** Reject cross-site mutating requests: JSON bodies only, and Origin (when present) must match Host. */
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path.startsWith('/hooks/')) return next(); // token-authenticated webhook, no cookies involved
  const origin = req.get('origin');
  if (origin) {
    let host: string;
    try {
      host = new URL(origin).host;
    } catch {
      throw new HttpError(403, 'Cross-site request refused.');
    }
    const allowed = [req.get('host'), ...(process.env.UTMOS_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/^https?:\/\//, ''))].filter(Boolean);
    if (!allowed.includes(host)) throw new HttpError(403, 'Cross-site request refused.');
  }
  const len = Number(req.get('content-length') ?? 0);
  if (len > 0 && !req.is('application/json')) throw new HttpError(415, 'Send JSON (Content-Type: application/json).');
  next();
}

/** Fixed-window limiter, in memory (one server process). */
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
      if (this.hits.size > 10_000) this.prune(now);
      return { ok: true, retryAfterSec: 0 };
    }
    h.count++;
    return { ok: h.count <= this.max, retryAfterSec: Math.ceil((h.reset - now) / 1000) };
  }
  reset(key: string): void {
    this.hits.delete(key);
  }
  private prune(now: number): void {
    for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
  }
}
