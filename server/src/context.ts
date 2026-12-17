import type { Request } from 'express';
import { nowFrom, type Concept, type Delta, type GateContext, type Workspace } from '@utmos/shared';
import type { AiRunner } from './ai';
import type { AuthedRequest } from './auth';
import type { Db } from './db/index';
import { HttpError } from './http';
import { loadWorkspace, saveDelta } from './repo';

export interface AppContext {
  db: Db;
  ai: AiRunner;
}

export const userIdOf = (req: Request) => (req as AuthedRequest).userId;

export interface MutationResult<T> {
  delta: Delta;
  result?: T;
  /** Counts as learning activity: updates settings.lastActiveAt (used by the recovery protocol). */
  activity?: boolean;
}

/**
 * Load the user's workspace inside a transaction, apply a pure domain action, persist the delta.
 * "now" honours the simulated clock offset in settings, so engines and storage agree.
 */
export async function mutate<T = undefined>(
  ctx: AppContext,
  userId: string,
  fn: (ws: Workspace, now: Date) => MutationResult<T> | Promise<MutationResult<T>>,
): Promise<{ delta: Delta; result?: T }> {
  return ctx.db.transaction(async (tx) => {
    if (ctx.db.kind === 'postgres') await tx.query('select pg_advisory_xact_lock(hashtext($1))', [userId]);
    const ws = await loadWorkspace(tx, userId);
    const now = nowFrom(ws.settings);
    const out = await fn(ws, now);
    const delta: Delta = { ...out.delta };
    if (out.activity) delta.settings = { ...(delta.settings ?? ws.settings), lastActiveAt: now.toISOString() };
    await saveDelta(tx, userId, delta);
    return { delta, result: out.result };
  });
}

export function findConcept(ws: Workspace, id: string): Concept {
  const c = ws.concepts.find((x) => x.id === id);
  if (!c) throw new HttpError(404, 'Concept not found.');
  return c;
}

export function gateContext(ws: Workspace): GateContext {
  return { evidence: ws.evidence, cards: ws.cards, reviewLogs: ws.reviewLogs };
}
