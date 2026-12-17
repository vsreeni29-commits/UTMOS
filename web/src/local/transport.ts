/**
 * Browser-only transport (pages build). Replaces ../transport.ts: instead of calling a server,
 * it runs UTMOS's own server route modules inside the browser. vite.config.ts swaps their storage,
 * auth and AI modules for the browser stand-ins in this folder, so the rules, validation and
 * error messages are exactly the server's.
 *
 * Mounting mirrors server/src/app.ts. Not mounted here: the inbound webhook (a browser cannot
 * receive requests) and email/password accounts (the workspace belongs to this browser profile).
 */
import { seedWorkspace } from '@utmos/shared';
import type { Request, Response } from 'express';
import type { AppContext } from '../../../server/src/context';
import { HttpError, errorHandler } from '../../../server/src/http';
import { conceptRoutes } from '../../../server/src/routes/concepts';
import { aiRoutes } from '../../../server/src/routes/integrations';
import { practiceRoutes } from '../../../server/src/routes/practice';
import { studyRoutes } from '../../../server/src/routes/study';
import { workspaceRoutes } from '../../../server/src/routes/workspace';
import type { Reply } from '../transport';
import { createAiRunner } from './ai';
import { ShimResponse, type ShimRequest, type ShimRouter } from './express';
import { replaceWorkspace } from './repo';
import { hasWorkspace, requestPersistence, transaction } from './store';

// workspace.ts sends file bodies with Buffer.from(Uint8Array); in the browser the bytes are enough.
const g = globalThis as { Buffer?: unknown };
if (!g.Buffer) g.Buffer = { from: (bytes: Uint8Array) => bytes };

const LOCAL_USER = { id: 'local', email: '' };

const ctx = {
  db: {
    kind: 'browser',
    transaction,
    query: async () => {
      throw new Error('Browser build: SQL is not available.');
    },
  },
  ai: createAiRunner(),
} as unknown as AppContext;

const asShim = (r: unknown) => r as unknown as ShimRouter;

const MOUNTS: { prefix: string; router: ShimRouter }[] = [
  { prefix: '/concepts', router: asShim(conceptRoutes(ctx)) },
  { prefix: '/ai', router: asShim(aiRoutes(ctx)) },
  { prefix: '', router: asShim(practiceRoutes(ctx)) },
  { prefix: '', router: asShim(studyRoutes(ctx)) },
  { prefix: '', router: asShim(workspaceRoutes(ctx)) },
];

let initialised = false;

async function workspaceExists(): Promise<boolean> {
  if (!initialised) initialised = await hasWorkspace();
  return initialised;
}

function validTimezone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

/** Accounts are replaced by "this browser": /auth/register starts a workspace, /auth/me reports one. */
async function authRoute(req: ShimRequest, res: ShimResponse): Promise<void> {
  const route = `${req.method} ${req.path}`;
  if (route === 'GET /auth/me') {
    if (!(await workspaceExists())) throw new HttpError(401, 'No workspace in this browser yet.');
    res.json({ user: LOCAL_USER });
    return;
  }
  if (route === 'POST /auth/register') {
    const body = (req.body ?? {}) as { withDemo?: unknown; timezone?: unknown };
    const ws = seedWorkspace(new Date(), validTimezone(body.timezone), body.withDemo !== false);
    await transaction((tx) => replaceWorkspace(tx, LOCAL_USER.id, ws));
    initialised = true;
    requestPersistence();
    res.status(201).json({ user: LOCAL_USER });
    return;
  }
  if (route === 'POST /auth/logout') {
    res.json({ ok: true });
    return;
  }
  throw new HttpError(404, 'Not available in the browser-only version.');
}

async function dispatch(method: string, fullPath: string, body: unknown): Promise<ShimResponse> {
  const url = new URL(fullPath, 'http://utmos.local');
  const req: ShimRequest = {
    method,
    path: url.pathname,
    params: {},
    query: Object.fromEntries(url.searchParams),
    // Same isolation as a network hop: handlers never share objects with the UI.
    body: body === undefined ? {} : JSON.parse(JSON.stringify(body)),
    ip: 'local',
    cookies: {},
    userId: LOCAL_USER.id,
    userEmail: LOCAL_USER.email,
  };
  const res = new ShimResponse();
  try {
    if (req.path.startsWith('/auth/')) {
      await authRoute(req, res);
      return res;
    }
    if (req.path.startsWith('/hooks/')) throw new HttpError(404, 'The automation webhook needs the server version of UTMOS.');
    if (!(await workspaceExists())) throw new HttpError(401, 'No workspace in this browser yet.');
    for (const m of MOUNTS) {
      if (m.prefix && req.path !== m.prefix && !req.path.startsWith(`${m.prefix}/`)) continue;
      const found = m.router.find(method, req.path.slice(m.prefix.length));
      if (!found) continue;
      req.params = found.params;
      await found.handler(req, res);
      if (!res.ended) throw new Error(`Browser build: ${method} ${req.path} finished without a response.`);
      return res;
    }
    throw new HttpError(404, 'Not found.');
  } catch (err) {
    const out = new ShimResponse();
    errorHandler(err, req as unknown as Request, out as unknown as Response, () => undefined);
    return out;
  }
}

export async function send(method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await dispatch(method, path, body);
  const data = res.isJson ? JSON.parse(JSON.stringify(res.body ?? null)) : null;
  return { status: res.statusCode, data };
}

/** Run a file export locally and hand the bytes to the browser as a download. */
export async function openDownload(path: string): Promise<void> {
  const res = await dispatch('GET', path, undefined);
  if (res.statusCode >= 400) {
    const msg = (res.body as { error?: string } | null)?.error ?? `Export failed (${res.statusCode}).`;
    throw new Error(msg);
  }
  const type = res.headers['content-type'] ?? 'application/octet-stream';
  const filename = /filename="([^"]+)"/.exec(res.headers['content-disposition'] ?? '')?.[1] ?? 'utmos-export';
  const blob = new Blob([res.body as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
