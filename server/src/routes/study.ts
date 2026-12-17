/** Cards & reviews, study sessions, journal, tasks-free settings and the recovery protocol. */
import { Router } from 'express';
import {
  CARD_TYPES,
  JOURNAL_TEMPLATES,
  applyRecoverySpread,
  createCard,
  reviewCard,
  settingsToScheduleOptions,
  uid,
  validateOutput,
  type Card,
  type JournalEntry,
  type JournalTemplateId,
  type Rating,
  type Session,
  type Settings,
} from '@utmos/shared';
import crypto from 'node:crypto';
import { z } from 'zod';
import { findConcept, mutate, userIdOf, type AppContext } from '../context';
import { HttpError, param, parseBody } from '../http';

const cardBody = z.object({
  conceptId: z.string().min(1),
  type: z.enum(CARD_TYPES),
  front: z.string().trim().min(1).max(20_000),
  back: z.string().trim().min(1).max(20_000),
  importance: z.number().int().min(1).max(5).default(3),
  procedural: z.boolean().optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
});

const planStep = z.object({
  id: z.string(),
  kind: z.string(),
  title: z.string().max(500),
  minutes: z.number().min(0).max(240),
  why: z.string().max(1000),
  conceptId: z.string().nullable().optional(),
  stage: z.number().int().min(0).max(13).nullable().optional(),
  taskId: z.string().nullable().optional(),
  href: z.string().max(500).optional(),
});

const templateIds = JOURNAL_TEMPLATES.map((t) => t.id) as [JournalTemplateId, ...JournalTemplateId[]];

const settingsBody = z
  .object({
    dailyBudgetMin: z.number().int().min(15).max(240),
    preferredTimes: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use HH:MM')).max(6),
    targetRetention: z.number().min(0.7).max(0.97),
    aiStrictness: z.enum(['strict', 'balanced', 'exploratory']),
    theme: z.enum(['system', 'light', 'dark']),
    scheduler: z.enum(['fsrs', 'sm2']),
    maxReviewsPerDay: z.number().int().min(10).max(1000),
    newCardsPerDay: z.number().int().min(0).max(200),
    clockOffsetDays: z.number().min(-3650).max(3650),
    timezone: z.string().max(64),
    defaultMode: z.enum(['new', 'implementation', 'revision', 'assessment']),
  })
  .partial()
  .refine((s) => {
    if (!s.timezone) return true;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: s.timezone });
      return true;
    } catch {
      return false;
    }
  }, 'timezone must be an IANA time zone such as Europe/London');

export function studyRoutes(ctx: AppContext): Router {
  const r = Router();

  // ----- Cards -----

  r.post('/cards', async (req, res) => {
    const body = parseBody(cardBody, req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      findConcept(ws, body.conceptId);
      const card = createCard(body, now);
      return { delta: { cards: [card] }, result: card.id };
    });
    res.status(201).json({ delta: out.delta, id: out.result });
  });

  r.post('/cards/import', async (req, res) => {
    const body = parseBody(z.object({ conceptId: z.string().min(1), raw: z.unknown() }), req.body);
    const v = validateOutput('flashcards', body.raw);
    if (!v.ok) throw new HttpError(422, 'The pasted cards do not match the schema.', { errors: v.errors });
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const c = findConcept(ws, body.conceptId);
      const cards = (v.data.cards as { type: Card['type']; front: string; back: string; importance: number }[]).map((x) =>
        createCard({ ...x, conceptId: c.id, aiGenerated: true, importance: Math.min(x.importance, c.importance + 1) }, now),
      );
      return { delta: { cards } };
    });
    res.status(201).json({ delta: out.delta, warnings: ['AI-generated cards: check every answer against a primary source before reviewing them.'] });
  });

  r.patch('/cards/:id', async (req, res) => {
    const body = parseBody(cardBody.omit({ conceptId: true }).partial().extend({ suspended: z.boolean().optional() }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const card = ws.cards.find((c) => c.id === param(req, 'id'));
      if (!card) throw new HttpError(404, 'Card not found.');
      return { delta: { cards: [{ ...card, ...body }] } };
    });
    res.json({ delta: out.delta });
  });

  r.delete('/cards/:id', async (req, res) => {
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const id = param(req, 'id');
      if (!ws.cards.some((c) => c.id === id)) throw new HttpError(404, 'Card not found.');
      return { delta: { removed: { cards: [id], reviewLogs: ws.reviewLogs.filter((l) => l.cardId === id).map((l) => l.id) } } };
    });
    res.json({ delta: out.delta });
  });

  r.post('/cards/:id/review', async (req, res) => {
    const body = parseBody(z.object({ rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const card = ws.cards.find((c) => c.id === param(req, 'id'));
      if (!card) throw new HttpError(404, 'Card not found.');
      const { card: next, log } = reviewCard(card, body.rating as Rating, now, settingsToScheduleOptions(ws.settings));
      return { delta: { cards: [next], reviewLogs: [log] }, result: { nextDue: next.fsrs.due, intervalDays: log.scheduledDays }, activity: true };
    });
    res.json({ delta: out.delta, ...out.result });
  });

  // ----- Recovery protocol -----

  r.post('/recovery/accept', async (req, res) => {
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const cards = applyRecoverySpread(ws, now);
      const settings: Settings = { ...ws.settings, recoveryDismissedAt: now.toISOString() };
      return { delta: { cards, settings }, activity: true };
    });
    res.json({ delta: out.delta });
  });

  // ----- Sessions -----

  r.post('/sessions', async (req, res) => {
    const body = parseBody(
      z.object({
        budgetMin: z.number().int().min(5).max(240),
        mode: z.enum(['new', 'implementation', 'revision', 'assessment']),
        plannedSteps: z.array(planStep).max(30),
        recovery: z.boolean().optional(),
      }),
      req.body,
    );
    const out = await mutate(ctx, userIdOf(req), (_ws, now) => {
      const s: Session = {
        id: uid('ss'),
        date: now.toISOString(),
        budgetMin: body.budgetMin,
        mode: body.mode,
        plannedSteps: body.plannedSteps as Session['plannedSteps'],
        completedSteps: [],
        notes: '',
        endedAt: null,
        recovery: body.recovery ?? false,
      };
      return { delta: { sessions: [s] }, result: s.id, activity: true };
    });
    res.status(201).json({ delta: out.delta, id: out.result });
  });

  r.patch('/sessions/:id', async (req, res) => {
    const body = parseBody(z.object({ completedSteps: z.array(z.string()).max(60), notes: z.string().max(20_000), end: z.boolean() }).partial(), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const s = ws.sessions.find((x) => x.id === param(req, 'id'));
      if (!s) throw new HttpError(404, 'Session not found.');
      const next: Session = {
        ...s,
        completedSteps: body.completedSteps ?? s.completedSteps,
        notes: body.notes ?? s.notes,
        endedAt: body.end ? now.toISOString() : s.endedAt,
      };
      return { delta: { sessions: [next] }, activity: true };
    });
    res.json({ delta: out.delta });
  });

  // ----- Journal -----

  r.post('/journal', async (req, res) => {
    const body = parseBody(
      z.object({ template: z.enum(templateIds), conceptId: z.string().nullable().default(null), fields: z.record(z.string(), z.string().max(50_000)) }),
      req.body,
    );
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      if (body.conceptId) findConcept(ws, body.conceptId);
      const j: JournalEntry = { id: uid('jn'), template: body.template, conceptId: body.conceptId, fields: body.fields, date: now.toISOString() };
      return { delta: { journal: [j] }, result: j.id };
    });
    res.status(201).json({ delta: out.delta, id: out.result });
  });

  r.patch('/journal/:id', async (req, res) => {
    const body = parseBody(z.object({ conceptId: z.string().nullable(), fields: z.record(z.string(), z.string().max(50_000)) }).partial(), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const j = ws.journal.find((x) => x.id === param(req, 'id'));
      if (!j) throw new HttpError(404, 'Journal entry not found.');
      if (body.conceptId) findConcept(ws, body.conceptId);
      return { delta: { journal: [{ ...j, ...body }] } };
    });
    res.json({ delta: out.delta });
  });

  r.delete('/journal/:id', async (req, res) => {
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const id = param(req, 'id');
      if (!ws.journal.some((j) => j.id === id)) throw new HttpError(404, 'Journal entry not found.');
      return { delta: { removed: { journal: [id] } } };
    });
    res.json({ delta: out.delta });
  });

  // ----- Settings -----

  r.put('/settings', async (req, res) => {
    const body = parseBody(settingsBody, req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => ({ delta: { settings: { ...ws.settings, ...body } } }));
    res.json({ delta: out.delta });
  });

  r.post('/settings/webhook-token', async (req, res) => {
    const body = parseBody(z.object({ enabled: z.boolean() }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => ({
      delta: { settings: { ...ws.settings, webhookToken: body.enabled ? crypto.randomBytes(24).toString('base64url') : null } },
    }));
    res.json({ delta: out.delta });
  });

  return r;
}
