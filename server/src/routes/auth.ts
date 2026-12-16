import crypto from 'node:crypto';
import { Router } from 'express';
import { seedWorkspace } from '@utmos/shared';
import { z } from 'zod';
import {
  RateLimiter,
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  destroySession,
  hashPassword,
  requireUser,
  setSessionCookie,
  verifyPassword,
  type AuthedRequest,
} from '../auth';
import type { AppContext } from '../context';
import { HttpError, parseBody } from '../http';
import { replaceWorkspace } from '../repo';

const credentials = z.object({
  email: z.string().trim().toLowerCase().email('enter a valid email address').max(254),
  password: z.string().min(10, 'use at least 10 characters').max(200),
});

const registerBody = credentials.extend({
  timezone: z.string().max(64).optional(),
  withDemo: z.boolean().optional(),
});

function validTimezone(tz: string | undefined): string {
  if (!tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

export function authRoutes(ctx: AppContext): Router {
  const r = Router();
  const limiter = new RateLimiter(Number(process.env.UTMOS_LOGIN_LIMIT ?? 10), 15 * 60_000);

  const limit = (key: string) => {
    const res = limiter.check(key);
    if (!res.ok) throw new HttpError(429, `Too many attempts. Try again in ${Math.ceil(res.retryAfterSec / 60)} minute(s).`);
  };

  r.post('/register', async (req, res) => {
    limit(`ip:${req.ip}`);
    const body = parseBody(registerBody, req.body);
    const existing = await ctx.db.query('select 1 from users where email = $1', [body.email]);
    if (existing.rows.length) throw new HttpError(409, 'An account with this email already exists. Sign in instead.');
    const id = crypto.randomUUID();
    const hash = await hashPassword(body.password);
    const ws = seedWorkspace(new Date(), validTimezone(body.timezone), body.withDemo ?? true);
    await ctx.db.transaction(async (tx) => {
      await tx.query('insert into users (id, email, password_hash) values ($1, $2, $3)', [id, body.email, hash]);
      await replaceWorkspace(tx, id, ws);
    });
    const s = await createSession(ctx.db, id);
    setSessionCookie(res, s.token, s.expires);
    res.status(201).json({ user: { id, email: body.email } });
  });

  r.post('/login', async (req, res) => {
    const body = parseBody(credentials, req.body);
    limit(`ip:${req.ip}`);
    limit(`email:${body.email}`);
    const { rows } = await ctx.db.query<{ id: string; password_hash: string }>('select id, password_hash from users where email = $1', [body.email]);
    // Compare against a dummy hash when the user is unknown, so timing doesn't reveal which emails exist.
    const ok = await verifyPassword(body.password, rows[0]?.password_hash ?? '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
    if (!rows[0] || !ok) throw new HttpError(401, 'Email or password is incorrect.');
    limiter.reset(`email:${body.email}`);
    const s = await createSession(ctx.db, rows[0].id);
    setSessionCookie(res, s.token, s.expires);
    res.json({ user: { id: rows[0].id, email: body.email } });
  });

  r.post('/logout', async (req, res) => {
    await destroySession(ctx.db, req.cookies?.[SESSION_COOKIE]);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  r.get('/me', requireUser(ctx.db), (req, res) => {
    const a = req as AuthedRequest;
    res.json({ user: { id: a.userId, email: a.userEmail } });
  });

  return r;
}
