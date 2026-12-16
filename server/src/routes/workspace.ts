/** Whole-workspace routes: load, JSON export/import/reset, library editing and file exports. */
import { Router, type Response } from 'express';
import {
  DEFAULT_ORCHESTRATION,
  DEFAULT_TOOLS,
  PROMPTS,
  nowFrom,
  safeFileName,
  seedWorkspace,
  toAnkiCsv,
  toIcs,
  vaultFiles,
  type OrchestrationRow,
  type PromptTemplate,
  type Tool,
  type Workspace,
} from '@utmos/shared';
import { strToU8, zipSync } from 'fflate';
import { z } from 'zod';
import { mutate, userIdOf, type AppContext } from '../context';
import { HttpError, param, parseBody } from '../http';
import { validateWorkspace } from '../importer';
import { loadSettings, loadWorkspace, replaceWorkspace } from '../repo';

const stage = z.number().int().min(0).max(13);

const promptBody = z.object({
  name: z.string().trim().min(1).max(200),
  stage: stage.nullable(),
  purpose: z.string().max(2000),
  recommendedTool: z.string().max(200),
  aiRole: z.string().max(500),
  inputs: z.array(z.string().max(100)).max(30),
  template: z.string().min(1).max(50_000),
  expectedOutput: z.string().max(5000),
  outputSchema: z.enum(['decomposition', 'diagnostic', 'flashcards', 'teachback', 'quiz']).nullable().optional(),
  verifyBy: z.string().max(2000),
  nextActivity: z.string().max(2000),
  category: z.string().max(100).optional(),
});

const toolBody = z.object({
  name: z.string().trim().min(1).max(200),
  purpose: z.string().max(2000),
  bestStages: z.array(stage).max(14),
  strengths: z.array(z.string().max(500)).max(20),
  limitations: z.array(z.string().max(500)).max(20),
  cost: z.string().max(200),
  freeTier: z.string().max(200),
  interactivity: z.enum(['low', 'medium', 'high']),
  alternatives: z.array(z.string().max(200)).max(20),
  url: z.string().url().nullable().optional(),
  verifyNote: z.string().max(1000),
});

const orchestrationBody = z.object({
  activity: z.string().max(500),
  primaryTool: z.string().max(200),
  secondTool: z.string().max(200).nullable(),
  secondToolWhy: z.string().max(1000).nullable(),
  aiRole: z.string().max(500),
  aiAllowed: z.enum(['yes', 'verify', 'hints-only', 'no', 'limited', 'after-attempt', 'practical-no', 'generation-only']),
  hallucinationRisk: z.enum(['low', 'medium', 'high']),
  passiveRisk: z.enum(['low', 'medium', 'high']),
  freeTier: z.string().max(200),
});

/** The webhook token is a credential: it never leaves the server in an export. */
function forExport(ws: Workspace): Workspace {
  return { ...ws, exportedAt: new Date().toISOString(), settings: { ...ws.settings, webhookToken: null } };
}

function download(res: Response, filename: string, type: string, body: string | Uint8Array): void {
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(typeof body === 'string' ? body : Buffer.from(body));
}

export function workspaceRoutes(ctx: AppContext): Router {
  const r = Router();

  r.get('/workspace', async (req, res) => {
    const ws = await ctx.db.transaction((tx) => loadWorkspace(tx, userIdOf(req)));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ workspace: ws, ai: { enabled: ctx.ai.enabled, reason: ctx.ai.reason, model: ctx.ai.model } });
  });

  // ----- JSON export / import / reset -----

  r.get('/export', async (req, res) => {
    const ws = await ctx.db.transaction((tx) => loadWorkspace(tx, userIdOf(req)));
    download(res, `utmos-workspace-${new Date().toISOString().slice(0, 10)}.json`, 'application/json; charset=utf-8', JSON.stringify(forExport(ws), null, 2));
  });

  r.post('/import', async (req, res) => {
    const body = parseBody(z.object({ workspace: z.unknown() }), req.body);
    const v = validateWorkspace(body.workspace);
    if (!v.ok) throw new HttpError(422, 'This file cannot be imported. Nothing was changed.', { errors: v.errors });
    const userId = userIdOf(req);
    const ws = await ctx.db.transaction(async (tx) => {
      const current = await loadSettings(tx, userId);
      // Keep this account's webhook token; imported files never carry one.
      const incoming: Workspace = { ...v.ws, settings: { ...v.ws.settings, webhookToken: current.webhookToken ?? null } };
      await replaceWorkspace(tx, userId, incoming);
      return loadWorkspace(tx, userId);
    });
    res.json({ workspace: ws });
  });

  r.post('/reset', async (req, res) => {
    const body = parseBody(z.object({ withDemo: z.boolean().default(false) }), req.body);
    const userId = userIdOf(req);
    const ws = await ctx.db.transaction(async (tx) => {
      const current = await loadSettings(tx, userId);
      const fresh = seedWorkspace(new Date(), current.timezone, body.withDemo);
      fresh.settings = { ...fresh.settings, theme: current.theme, webhookToken: current.webhookToken ?? null };
      await replaceWorkspace(tx, userId, fresh);
      return loadWorkspace(tx, userId);
    });
    res.json({ workspace: ws });
  });

  // ----- File exports: Anki CSV, calendar (.ics), Obsidian vault (.zip) -----

  r.get('/export/anki.csv', async (req, res) => {
    const ws = await ctx.db.transaction((tx) => loadWorkspace(tx, userIdOf(req)));
    const conceptId = typeof req.query.conceptId === 'string' ? req.query.conceptId : null;
    const cards = ws.cards.filter((c) => !c.suspended && (!conceptId || c.conceptId === conceptId));
    download(res, 'utmos-anki.csv', 'text/csv; charset=utf-8', toAnkiCsv(cards, ws.concepts));
  });

  r.get('/export/calendar.ics', async (req, res) => {
    const ws = await ctx.db.transaction((tx) => loadWorkspace(tx, userIdOf(req)));
    download(res, 'utmos-study-plan.ics', 'text/calendar; charset=utf-8', toIcs(ws, nowFrom(ws.settings)));
  });

  r.get('/export/obsidian.zip', async (req, res) => {
    const ws = await ctx.db.transaction((tx) => loadWorkspace(tx, userIdOf(req)));
    const files = vaultFiles(ws);
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));
    download(res, 'utmos-obsidian-vault.zip', 'application/zip', zip);
  });

  r.get('/export/concept/:id', async (req, res) => {
    const ws = await ctx.db.transaction((tx) => loadWorkspace(tx, userIdOf(req)));
    const c = ws.concepts.find((x) => x.id === param(req, 'id'));
    if (!c) throw new HttpError(404, 'Concept not found.');
    const files = vaultFiles({ ...ws, concepts: [c], journal: [] });
    const file = Object.entries(files).find(([p]) => p.startsWith('UTMOS/Concepts/'));
    download(res, `${safeFileName(c.name)}.md`, 'text/markdown; charset=utf-8', file?.[1] ?? '');
  });

  // ----- Prompt library, toolbox and orchestration table are editable -----

  r.put('/prompts/:id', async (req, res) => {
    const body = parseBody(promptBody, req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const id = param(req, 'id');
      const existing = ws.prompts.find((p) => p.id === id);
      const p: PromptTemplate = { ...(existing ?? { fullyWritten: false }), ...body, id, stage: body.stage as PromptTemplate['stage'], outputSchema: body.outputSchema ?? null };
      return { delta: { prompts: [p] } };
    });
    res.json({ delta: out.delta });
  });

  r.delete('/prompts/:id', async (req, res) => {
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const id = param(req, 'id');
      if (!ws.prompts.some((p) => p.id === id)) throw new HttpError(404, 'Prompt not found.');
      return { delta: { removed: { prompts: [id] } } };
    });
    res.json({ delta: out.delta });
  });

  r.put('/tools/:id', async (req, res) => {
    const body = parseBody(toolBody, req.body);
    const out = await mutate(ctx, userIdOf(req), () => {
      const t: Tool = { ...body, id: param(req, 'id'), bestStages: body.bestStages as Tool['bestStages'], url: body.url ?? null };
      return { delta: { tools: [t] } };
    });
    res.json({ delta: out.delta });
  });

  r.delete('/tools/:id', async (req, res) => {
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const id = param(req, 'id');
      if (!ws.tools.some((t) => t.id === id)) throw new HttpError(404, 'Tool not found.');
      return { delta: { removed: { tools: [id] } } };
    });
    res.json({ delta: out.delta });
  });

  r.put('/orchestration/:stage', async (req, res) => {
    const s = stage.parse(Number(param(req, 'stage')));
    const body = parseBody(orchestrationBody, req.body);
    const out = await mutate(ctx, userIdOf(req), () => {
      const row: OrchestrationRow = { ...body, stage: s as OrchestrationRow['stage'] };
      return { delta: { orchestration: [row] } };
    });
    res.json({ delta: out.delta });
  });

  r.post('/library/restore', async (req, res) => {
    const body = parseBody(z.object({ what: z.enum(['prompts', 'tools', 'orchestration']) }), req.body);
    // Restores the built-in entries (overwriting edits to them); entries the learner added are kept.
    const out = await mutate(ctx, userIdOf(req), () => {
      if (body.what === 'prompts') return { delta: { prompts: PROMPTS.map((p) => ({ ...p })) } };
      if (body.what === 'tools') return { delta: { tools: DEFAULT_TOOLS.map((t) => ({ ...t })) } };
      return { delta: { orchestration: DEFAULT_ORCHESTRATION.map((o) => ({ ...o })) } };
    });
    res.json({ delta: out.delta });
  });

  return r;
}
