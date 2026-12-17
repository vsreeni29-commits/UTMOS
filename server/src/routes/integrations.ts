/**
 * Integrations:
 *  - POST /api/hooks/:token — inbound webhook for n8n / Make / Zapier. Authenticated by the
 *    per-user token (rotatable in Settings). It can record events and create journal entries;
 *    it never creates evidence or changes levels, because evidence must come from the learner.
 *  - GET /api/ai/status, POST /api/ai/run — optional "Run here" for Prompt Bridge templates.
 */
import { Router } from 'express';
import {
  aiPolicy,
  fillTemplate,
  nowFrom,
  promptById,
  uid,
  validateOutput,
  type JournalEntry,
  type WebhookEvent,
} from '@utmos/shared';
import { z } from 'zod';
import { AI_SYSTEM_PROMPT } from '../ai';
import { RateLimiter } from '../auth';
import { userIdOf, type AppContext } from '../context';
import { HttpError, param, parseBody } from '../http';
import { appendWebhookEvent, loadSettings, loadWorkspace, saveDelta } from '../repo';

const hookBody = z.object({
  type: z.enum(['session-log', 'note', 'event']).default('event'),
  conceptId: z.string().max(200).nullable().optional(),
  title: z.string().max(500).optional(),
  text: z.string().max(20_000).optional(),
  fields: z.record(z.string().max(100), z.string().max(20_000)).optional(),
});

export function hookRoutes(ctx: AppContext): Router {
  const r = Router();
  const limiter = new RateLimiter(60, 60 * 60_000);

  r.post('/:token', async (req, res) => {
    const token = param(req, 'token');
    const lim = limiter.check(token);
    if (!lim.ok) throw new HttpError(429, 'Too many webhook calls this hour.');
    const { rows } = await ctx.db.query<{ user_id: string }>('select user_id from user_settings where webhook_token = $1', [token]);
    const userId = rows[0]?.user_id;
    if (!userId) throw new HttpError(404, 'Unknown webhook.');

    const parsed = hookBody.safeParse(req.body ?? {});
    const result = await ctx.db.transaction(async (tx) => {
      const settings = await loadSettings(tx, userId);
      const now = nowFrom(settings);
      const ev: WebhookEvent = {
        id: uid('wh'),
        receivedAt: now.toISOString(),
        payload: req.body ?? null,
        status: 'recorded',
      };
      if (!parsed.success) {
        ev.status = 'rejected';
        ev.note = parsed.error.issues.map((i) => `${i.path.join('.') || '(body)'}: ${i.message}`).join('; ');
        await appendWebhookEvent(tx, userId, ev);
        return { status: 422 as const, body: { error: 'Payload rejected.', errors: ev.note.split('; ') } };
      }
      const p = parsed.data;
      if (p.type === 'session-log' || p.type === 'note') {
        const ws = await loadWorkspace(tx, userId);
        const conceptId = p.conceptId && ws.concepts.some((c) => c.id === p.conceptId) ? p.conceptId : null;
        const fields =
          p.fields ??
          (p.type === 'session-log'
            ? { did: [p.title, p.text].filter(Boolean).join('\n\n') || 'Logged via automation webhook', surprised: '', stuck: '', next: '' }
            : { topic: p.title ?? 'Webhook note', source: 'Automation webhook', summary: p.text ?? '', questions: '', unverified: '' });
        const j: JournalEntry = { id: uid('jn'), template: p.type === 'session-log' ? 'session-log' : 'technical-note', conceptId, fields, date: now.toISOString() };
        await saveDelta(tx, userId, { journal: [j] });
        ev.status = 'journaled';
        ev.note = `Created journal entry ${j.id}. Webhooks never create evidence.`;
      } else {
        ev.note = 'Recorded. Webhooks never create evidence.';
      }
      await appendWebhookEvent(tx, userId, ev);
      return { status: 202 as const, body: { ok: true, id: ev.id, status: ev.status, note: ev.note } };
    });
    res.status(result.status).json(result.body);
  });

  return r;
}

export function aiRoutes(ctx: AppContext): Router {
  const r = Router();
  const limiter = new RateLimiter(Number(process.env.UTMOS_AI_RUNS_PER_HOUR ?? 30), 60 * 60_000);

  r.get('/status', (_req, res) => {
    res.json({ enabled: ctx.ai.enabled, reason: ctx.ai.reason, model: ctx.ai.model });
  });

  r.post('/run', async (req, res) => {
    const body = parseBody(
      z.object({
        promptId: z.string().min(1),
        vars: z.record(z.string(), z.string().max(20_000)).default({}),
        stage: z.number().int().min(0).max(13).nullable().optional(),
      }),
      req.body,
    );
    const userId = userIdOf(req);
    const ws = await ctx.db.transaction((tx) => loadWorkspace(tx, userId));
    const tpl = ws.prompts.find((p) => p.id === body.promptId) ?? promptById(body.promptId);
    if (!tpl) throw new HttpError(404, 'Prompt template not found.');
    const stage = body.stage ?? tpl.stage;
    if (stage != null) {
      const policy = aiPolicy(stage as never, ws.settings, ws.orchestration.find((o) => o.stage === stage));
      if (policy.locked) throw new HttpError(423, `${policy.label}: ${policy.explanation}`);
    }
    if (!ctx.ai.enabled) throw new HttpError(503, `Run here is unavailable: ${ctx.ai.reason} Copy the prompt into your AI tool instead.`);
    const lim = limiter.check(userId);
    if (!lim.ok) throw new HttpError(429, `AI run limit reached. Try again in ${Math.ceil(lim.retryAfterSec / 60)} minute(s).`);
    const prompt = fillTemplate(tpl.template, body.vars);
    if (prompt.length > 60_000) throw new HttpError(413, 'The filled prompt is too long.');
    const out = await ctx.ai.run({ system: AI_SYSTEM_PROMPT, prompt });
    const validation = tpl.outputSchema ? validateOutput(tpl.outputSchema, out.text) : null;
    res.json({
      text: out.text,
      model: out.model,
      fellBack: out.fellBack,
      outputSchema: tpl.outputSchema ?? null,
      validation,
      ranAt: new Date().toISOString(),
    });
  });

  return r;
}
