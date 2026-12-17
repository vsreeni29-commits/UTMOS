import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { csrfGuard, requireUser } from './auth';
import type { AppContext } from './context';
import { errorHandler, HttpError } from './http';
import { authRoutes } from './routes/auth';
import { conceptRoutes } from './routes/concepts';
import { aiRoutes, hookRoutes } from './routes/integrations';
import { practiceRoutes } from './routes/practice';
import { studyRoutes } from './routes/study';
import { workspaceRoutes } from './routes/workspace';

export interface AppOptions {
  /** Directory with the built web app (served with SPA fallback). */
  staticDir?: string | null;
}

export function createApp(ctx: AppContext, opts: AppOptions = {}): express.Express {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.UTMOS_TRUST_PROXY) app.set('trust proxy', process.env.UTMOS_TRUST_PROXY === 'true' ? true : process.env.UTMOS_TRUST_PROXY);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '25mb' }));
  api.use(cookieParser());
  api.use(csrfGuard);

  api.get('/health', async (_req, res) => {
    await ctx.db.query('select 1');
    res.json({ ok: true, db: ctx.db.kind });
  });
  api.use('/auth', authRoutes(ctx));
  api.use('/hooks', express.json({ limit: '64kb' }), hookRoutes(ctx));

  const authed = express.Router();
  authed.use(requireUser(ctx.db));
  authed.use('/concepts', conceptRoutes(ctx));
  authed.use('/ai', aiRoutes(ctx));
  authed.use(practiceRoutes(ctx));
  authed.use(studyRoutes(ctx));
  authed.use(workspaceRoutes(ctx));
  api.use(authed);

  api.use((_req, _res) => {
    throw new HttpError(404, 'Not found.');
  });
  api.use(errorHandler);
  app.use('/api', api);

  const dir = opts.staticDir;
  if (dir && fs.existsSync(path.join(dir, 'index.html'))) {
    app.use(express.static(dir, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(dir, 'index.html'));
    });
  }
  return app;
}
