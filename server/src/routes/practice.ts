/**
 * Evidence-producing routes: manual evidence, teach-backs, assessments, practice attempts and
 * delayed checks. Every path goes through the shared mastery engine, so the rules (AI-assisted
 * work excluded from Level 4+, delayed checks, decay) hold no matter which screen called it.
 */
import { Router } from 'express';
import {
  RuleError,
  TEACHBACK_RUBRIC,
  addArtifact,
  buildAttempt,
  buildEvidence,
  delayedCheckEvidence,
  evidenceFromAttempt,
  recordEvidence,
  stageStatusOf,
  submitAssessment,
  teachbackEvidence,
  type Concept,
  type Delta,
  type Evidence,
  type Level,
  type Task,
  type Workspace,
} from '@utmos/shared';
import { z } from 'zod';
import { findConcept, mutate, userIdOf, type AppContext } from '../context';
import { HttpError, param, parseBody } from '../http';

const confidence = z.number().int().min(1).max(5);
const ARTIFACT_REQUIRED = new Set(['lab', 'implementation', 'debug', 'optimization', 'adr', 'transfer']);

const evidenceBody = z.object({
  type: z.enum(['quiz', 'teachback', 'lab', 'implementation', 'debug', 'optimization', 'adr', 'transfer']),
  score: z.number().min(0).max(1),
  passed: z.boolean(),
  hintMax: z.number().int().min(0).max(5).default(0),
  aiAssisted: z.boolean().default(false),
  pasted: z.boolean().default(false),
  notesUsed: z.boolean().optional(),
  passesOwnTests: z.boolean().optional(),
  withinTimeBox: z.boolean().optional(),
  improvementPct: z.number().min(-100).max(100_000).nullable().optional(),
  alternativesConsidered: z.number().int().min(0).max(20).optional(),
  confidenceBefore: confidence.nullable().optional(),
  rubric: z.record(z.string(), z.number().min(0).max(4)).optional(),
  artifactRef: z.string().trim().max(2000).nullable().optional(),
  notes: z.string().max(10_000).optional(),
});

/** Persist evidence through the mastery engine and collect everything that changed. */
function applyEvidence(ws: Workspace, concept: Concept, ev: Evidence, now: Date, openTasksOverride?: Task[]) {
  const open = openTasksOverride ?? ws.tasks.filter((t) => !t.doneAt);
  const out = recordEvidence(concept, ws.evidence, open, ev, now);
  return out;
}

export function practiceRoutes(ctx: AppContext): Router {
  const r = Router();

  // Manual evidence (work done outside the app). Practical types must point at an artifact.
  r.post('/concepts/:id/evidence', async (req, res) => {
    const body = parseBody(evidenceBody, req.body);
    if (ARTIFACT_REQUIRED.has(body.type) && !body.artifactRef)
      throw new RuleError('Evidence needs an artifact.', ['Link the repo, test output, ADR or write-up this evidence refers to.']);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const c = findConcept(ws, param(req, 'id'));
      const ev = buildEvidence({ ...body, conceptId: c.id, source: 'manual' }, now);
      const o = applyEvidence(ws, c, ev, now);
      return { delta: { concepts: [o.concept], evidence: [ev], tasks: o.tasks }, result: { evidenceId: ev.id, levelChanged: o.levelChanged }, activity: true };
    });
    res.status(201).json({ delta: out.delta, ...out.result });
  });

  r.post('/concepts/:id/teachback', async (req, res) => {
    const body = parseBody(
      z.object({
        text: z.string().trim().min(1, 'write or transcribe your explanation').max(100_000),
        recordingUrl: z.string().url().nullable().optional(),
        notesUsed: z.boolean(),
        rubric: z.object(Object.fromEntries(TEACHBACK_RUBRIC.map((k) => [k, z.number().min(0).max(4)])) as Record<(typeof TEACHBACK_RUBRIC)[number], z.ZodNumber>),
        aiScored: z.boolean().default(false),
        confidenceBefore: confidence.nullable().optional(),
        pasted: z.boolean().default(false),
      }),
      req.body,
    );
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      let c = findConcept(ws, param(req, 'id'));
      c = addArtifact(
        c,
        10,
        { kind: 'teachback', title: `Teach-back ${now.toISOString().slice(0, 10)}${body.notesUsed ? ' (with notes)' : ''}`, content: body.text, url: body.recordingUrl ?? null, pasted: body.pasted },
        now,
      );
      const artifact = stageStatusOf(c, 10).artifacts.at(-1)!;
      const ev = { ...teachbackEvidence({ ...body, conceptId: c.id }, now), artifactRef: `artifact:${artifact.id}` };
      const o = applyEvidence(ws, c, ev, now);
      return { delta: { concepts: [o.concept], evidence: [ev], tasks: o.tasks }, result: { evidenceId: ev.id, passed: ev.passed }, activity: true };
    });
    res.status(201).json({ delta: out.delta, ...out.result });
  });

  r.post('/concepts/:id/assessment', async (req, res) => {
    const body = parseBody(
      z.object({
        answers: z.record(z.string(), z.number().int().min(0).max(10)),
        confidence: z.number({ error: 'rate your confidence (1–5) before the assessment' }).int().min(1).max(5),
        practical: z
          .object({
            passed: z.boolean(),
            passesOwnTests: z.boolean(),
            pasted: z.boolean().default(false),
            minutes: z.number().min(0).max(600).default(0),
            artifactRef: z.string().trim().max(2000).nullable().optional(),
            notes: z.string().max(5000).optional(),
          })
          .optional(),
      }),
      req.body,
    );
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const c0 = findConcept(ws, param(req, 'id'));
      if (!c0.assessment) throw new HttpError(400, 'This concept has no assessment yet. Import one from the Prompt Library (Mastery assessment prompt).');
      const a = submitAssessment(c0, c0.assessment, body.answers, body.confidence, now);
      const first = applyEvidence(ws, a.concept, a.evidence, now);
      let concept = first.concept;
      const evidence: Evidence[] = [a.evidence];
      const tasks: Task[] = [...a.tasks, ...first.tasks];
      if (body.practical) {
        const p = body.practical;
        const pe = buildEvidence(
          {
            conceptId: c0.id,
            type: 'implementation',
            level: 4,
            score: p.passed ? 1 : 0,
            passed: p.passed,
            passesOwnTests: p.passesOwnTests,
            pasted: p.pasted,
            hintMax: 0,
            aiAssisted: false,
            withinTimeBox: p.minutes > 0 && p.minutes <= c0.assessment.practical.timeBoxMin,
            artifactRef: p.artifactRef ?? `assessment:${c0.assessment.id}:practical`,
            source: 'assessment',
            notes: p.notes ?? 'Assessment practical (AI-free).',
            date: new Date(now.getTime() + 1).toISOString(),
          },
          now,
        );
        const wsAfter = { ...ws, evidence: [...ws.evidence, a.evidence], tasks: [...ws.tasks, ...tasks] };
        const second = applyEvidence(wsAfter, concept, pe, now);
        concept = second.concept;
        evidence.push(pe);
        tasks.push(...second.tasks);
      }
      return {
        delta: { concepts: [concept], evidence, tasks: dedupeTasks(tasks) },
        result: { score: a.score, passed: a.passed, wrong: a.wrong, routes: a.routes },
        activity: true,
      };
    });
    res.json({ delta: out.delta, ...out.result });
  });

  r.post('/concepts/:id/attempts', async (req, res) => {
    const body = parseBody(
      z.object({
        exerciseId: z.string().min(1),
        hintMax: z.number().int().min(0).max(5),
        prediction: z.string().max(10_000).default(''),
        predictionCorrect: z.boolean().nullable().default(null),
        pasted: z.boolean().default(false),
        passed: z.boolean(),
        minutes: z.number().min(0).max(600),
        notes: z.string().max(10_000).optional(),
        aiUsed: z.boolean().default(false),
        passesOwnTests: z.boolean().optional(),
        improvementPct: z.number().min(-100).max(100_000).nullable().optional(),
        alternativesConsidered: z.number().int().min(0).max(20).optional(),
        selfScore: z.number().min(0).max(4).optional(),
        artifactRef: z.string().trim().max(2000).nullable().optional(),
      }),
      req.body,
    );
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const c = findConcept(ws, param(req, 'id'));
      const ex = c.exercises.find((e) => e.id === body.exerciseId);
      if (!ex) throw new HttpError(404, 'Exercise not found.');
      if (ex.predictionPrompt && !body.prediction.trim())
        throw new RuleError('Predict before you run.', ['Write down what you expect to happen before running or checking the answer.']);
      const attempt = buildAttempt({ ...body, conceptId: c.id, rung: ex.rung }, now);
      const ev = evidenceFromAttempt(attempt, ex, body);
      const delta: Delta = { attempts: [attempt] };
      let concept: Concept = { ...c, timeInvested: c.timeInvested + attempt.minutes };
      if (ev) {
        attempt.evidenceId = ev.id;
        const o = applyEvidence(ws, concept, ev, now);
        concept = o.concept;
        delta.evidence = [ev];
        delta.tasks = o.tasks;
      }
      delta.concepts = [concept];
      return {
        delta,
        result: {
          attemptId: attempt.id,
          aiAssisted: attempt.aiAssisted,
          evidenceId: ev?.id ?? null,
          countsTowardL4: ev ? !(ev.aiAssisted || ev.pasted || ev.hintMax >= 4) : false,
        },
        activity: true,
      };
    });
    res.status(201).json({ delta: out.delta, ...out.result });
  });

  // ----- Tasks: delayed checks and remediation -----

  r.post('/tasks/:id/delayed-check', async (req, res) => {
    const body = parseBody(z.object({ passed: z.boolean(), score: z.number().min(0).max(1) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const task = ws.tasks.find((t) => t.id === param(req, 'id'));
      if (!task || task.kind !== 'delayed-check') throw new HttpError(404, 'Delayed check not found.');
      if (task.doneAt) throw new HttpError(409, 'This delayed check is already done.');
      if (!task.conceptId) throw new HttpError(400, 'This check is not linked to a concept.');
      const c = findConcept(ws, task.conceptId);
      const source = ws.evidence.find((e) => e.id === task.sourceEvidenceId);
      const ev = delayedCheckEvidence(task, c, body.passed, body.score, now, source?.date);
      const open = ws.tasks.filter((t) => !t.doneAt && t.id !== task.id);
      const o = applyEvidence(ws, c, ev, now, open);
      const done: Task = { ...task, doneAt: now.toISOString() };
      return {
        delta: { concepts: [o.concept], evidence: [ev], tasks: dedupeTasks([done, ...o.tasks]) },
        result: { passed: ev.passed, effectiveLevel: o.concept.effectiveLevel, previousLevel: c.effectiveLevel as Level },
        activity: true,
      };
    });
    res.json({ delta: out.delta, ...out.result });
  });

  r.post('/tasks/:id/done', async (req, res) => {
    const body = parseBody(z.object({ done: z.boolean().default(true) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const task = ws.tasks.find((t) => t.id === param(req, 'id'));
      if (!task) throw new HttpError(404, 'Task not found.');
      if (task.kind === 'delayed-check' && body.done)
        throw new RuleError('Delayed checks are completed by taking them.', ['Answer the check closed-book; the result is recorded as evidence.']);
      return { delta: { tasks: [{ ...task, doneAt: body.done ? now.toISOString() : null }] }, activity: body.done };
    });
    res.json({ delta: out.delta });
  });

  return r;
}

function dedupeTasks(tasks: Task[]): Task[] {
  const m = new Map<string, Task>();
  for (const t of tasks) m.set(t.id, t);
  return [...m.values()];
}
