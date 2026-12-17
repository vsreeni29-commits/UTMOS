import { Router } from 'express';
import {
  RuleError,
  STAGE_IDS,
  addArtifact,
  applyLevelUpdate,
  checkLevelClaim,
  completeStage,
  createConcept,
  expandNode,
  importDecomposition,
  reopenStage,
  removeArtifact,
  setChecklistItem,
  stageStatusOf,
  startStage,
  takeDiagnostic,
  uid,
  validateOutput,
  type Assessment,
  type Concept,
  type DiagnosticQuestion,
  type Exercise,
  type Level,
  type LevelEvent,
  type StageId,
} from '@utmos/shared';
import { z } from 'zod';
import { findConcept, gateContext, mutate, userIdOf, type AppContext } from '../context';
import { HttpError, param, parseBody } from '../http';

const level = z.number().int().min(0).max(7);
const conceptType = z.enum(['protocol', 'language-feature', 'algorithm', 'architecture', 'tool', 'theory', 'general']);
const intendedUse = z.enum(['interview', 'production', 'architecture', 'curiosity']);

const intakeBody = z.object({
  name: z.string().trim().min(1).max(120),
  domain: z.string().trim().max(80).default('General'),
  conceptType: conceptType.default('general'),
  familiarity: z.number().int().min(0).max(4).default(0),
  intendedUse: intendedUse.default('production'),
  targetLevel: level.default(4),
  importance: z.number().int().min(1).max(5).default(3),
  objective: z.string().max(500).optional(),
  parentId: z.string().nullable().optional(),
});

const patchBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    domain: z.string().trim().max(80),
    objective: z.string().max(500),
    targetLevel: level,
    importance: z.number().int().min(1).max(5),
    status: z.enum(['active', 'paused', 'archived']),
    conceptType,
    intendedUse,
    prereqIds: z.array(z.string()).max(200),
    relatedIds: z.array(z.string()).max(200),
    coverage: z.record(z.string(), z.enum(['todo', 'covered', 'na'])),
    misconceptions: z.array(z.string().max(500)).max(100),
    gaps: z.array(z.string().max(500)).max(100),
    timeInvested: z.number().min(0).max(1_000_000),
  })
  .partial();

const verification = z.object({
  checkedDocs: z.boolean(),
  reproduced: z.boolean(),
  crossChecked: z.boolean(),
  versionNoted: z.string().max(200),
});

const artifactBody = z.object({
  kind: z.enum(['note', 'diagram', 'repo', 'experiment', 'debug', 'teachback', 'test', 'adr', 'link']),
  title: z.string().trim().min(1).max(200),
  content: z.string().max(200_000).optional(),
  url: z
    .string()
    .url()
    .refine((u) => /^https?:\/\//i.test(u), 'must be an http(s) URL')
    .nullable()
    .optional(),
  pasted: z.boolean().optional(),
  aiAssisted: z.boolean().optional(),
  verification: verification.optional(),
});

const exerciseBody = z.object({
  rung: z.number().int().min(0).max(13),
  title: z.string().trim().min(1).max(200),
  prompt: z.string().trim().min(1).max(20_000),
  workedExample: z.string().max(20_000).optional(),
  starter: z.string().max(20_000).optional(),
  predictionPrompt: z.string().max(2000).optional(),
  expectedOutput: z.string().max(5000).optional(),
  hints: z.array(z.string().max(5000)).length(5),
  timeBoxMin: z.number().int().min(1).max(600),
  aiFree: z.boolean().optional(),
});

function stageParam(raw: string): StageId {
  const n = Number(raw);
  if (!STAGE_IDS.includes(n as StageId)) throw new HttpError(400, 'Stage must be 0–13.');
  return n as StageId;
}

export function conceptRoutes(ctx: AppContext): Router {
  const r = Router();

  r.post('/', async (req, res) => {
    const body = parseBody(intakeBody, req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      if (body.parentId && !ws.concepts.some((c) => c.id === body.parentId)) throw new HttpError(400, 'Parent concept not found.');
      const c = createConcept({ ...body, targetLevel: body.targetLevel as Level }, now);
      return { delta: { concepts: [c] }, result: c.id };
    });
    res.status(201).json({ delta: out.delta, id: out.result });
  });

  r.patch('/:id', async (req, res) => {
    const body = parseBody(patchBody, req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const c = findConcept(ws, param(req, 'id'));
      const ids = new Set(ws.concepts.map((x) => x.id));
      for (const k of ['prereqIds', 'relatedIds'] as const) {
        const list = body[k];
        if (list && list.some((x) => !ids.has(x) || x === c.id)) throw new HttpError(400, `${k} must reference other existing concepts.`);
      }
      const next: Concept = { ...c, ...body, targetLevel: (body.targetLevel ?? c.targetLevel) as Level };
      return { delta: { concepts: [next] } };
    });
    res.json({ delta: out.delta });
  });

  r.delete('/:id', async (req, res) => {
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const c = findConcept(ws, param(req, 'id'));
      const cardIds = ws.cards.filter((x) => x.conceptId === c.id).map((x) => x.id);
      const touched: Concept[] = [];
      for (const other of ws.concepts) {
        if (other.id === c.id) continue;
        const refs = other.parentId === c.id || other.prereqIds.includes(c.id) || other.relatedIds.includes(c.id) || other.knowledgeMap?.nodes.some((n) => n.expandedConceptId === c.id);
        if (!refs) continue;
        touched.push({
          ...other,
          parentId: other.parentId === c.id ? null : other.parentId,
          prereqIds: other.prereqIds.filter((x) => x !== c.id),
          relatedIds: other.relatedIds.filter((x) => x !== c.id),
          knowledgeMap: other.knowledgeMap
            ? { ...other.knowledgeMap, nodes: other.knowledgeMap.nodes.map((n) => (n.expandedConceptId === c.id ? { ...n, expandedConceptId: null } : n)) }
            : null,
        });
      }
      const journal = ws.journal.filter((j) => j.conceptId === c.id).map((j) => ({ ...j, conceptId: null }));
      return {
        delta: {
          concepts: touched,
          journal,
          removed: {
            concepts: [c.id],
            evidence: ws.evidence.filter((x) => x.conceptId === c.id).map((x) => x.id),
            cards: cardIds,
            reviewLogs: ws.reviewLogs.filter((x) => cardIds.includes(x.cardId)).map((x) => x.id),
            attempts: ws.attempts.filter((x) => x.conceptId === c.id).map((x) => x.id),
            tasks: ws.tasks.filter((x) => x.conceptId === c.id).map((x) => x.id),
          },
        },
      };
    });
    res.json({ delta: out.delta });
  });

  // ----- Diagnostic -----

  r.post('/:id/diagnostic', async (req, res) => {
    const body = parseBody(z.object({ answers: z.record(z.string(), z.number().int().min(0).max(10)) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const c = findConcept(ws, param(req, 'id'));
      const missing = c.diagnosticQuestions.filter((q) => body.answers[q.id] == null);
      if (missing.length) throw new RuleError('Answer every diagnostic question.', missing.map((q) => `Unanswered: ${q.prompt}`));
      const next = takeDiagnostic(c, body.answers, now);
      return { delta: { concepts: [next] }, activity: true };
    });
    res.json({ delta: out.delta });
  });

  r.post('/:id/diagnostic/import', async (req, res) => {
    const body = parseBody(z.object({ raw: z.unknown() }), req.body);
    const v = validateOutput('diagnostic', body.raw);
    if (!v.ok) throw new HttpError(422, 'The pasted diagnostic does not match the schema.', { errors: v.errors });
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const c = findConcept(ws, param(req, 'id'));
      const questions: DiagnosticQuestion[] = (v.data.questions as DiagnosticQuestion[]).map((q, i) => ({ ...q, id: `dq${i + 1}` }));
      return { delta: { concepts: [{ ...c, diagnosticQuestions: questions }] } };
    });
    res.json({ delta: out.delta, warnings: v.warnings });
  });

  // ----- Decomposition (Prompt Bridge paste) -----

  r.post('/:id/decomposition', async (req, res) => {
    const body = parseBody(z.object({ raw: z.unknown(), verification: verification.optional() }), req.body);
    const v = validateOutput('decomposition', body.raw);
    if (!v.ok) throw new HttpError(422, 'The pasted decomposition does not match the schema.', { errors: v.errors });
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const c = findConcept(ws, param(req, 'id'));
      const next = importDecomposition(c, v.data, ws.concepts, now);
      if (body.verification && next.knowledgeMap) next.knowledgeMap = { ...next.knowledgeMap, verification: body.verification };
      return { delta: { concepts: [next] } };
    });
    const map = out.delta.concepts?.[0]?.knowledgeMap;
    res.json({ delta: out.delta, warnings: [...v.warnings, ...(map?.warnings ?? [])] });
  });

  r.post('/:id/expand', async (req, res) => {
    const body = parseBody(z.object({ nodeId: z.string().min(1) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const parent = findConcept(ws, param(req, 'id'));
      const { parent: p, child } = expandNode(parent, body.nodeId, now);
      return { delta: { concepts: [p, child] }, result: child.id };
    });
    res.status(201).json({ delta: out.delta, id: out.result });
  });

  // ----- Stages -----

  r.post('/:id/stages/:stage/start', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const out = await mutate(ctx, userIdOf(req), (ws, now) => ({ delta: { concepts: [startStage(findConcept(ws, param(req, 'id')), stage, now)] } }));
    res.json({ delta: out.delta });
  });

  r.post('/:id/stages/:stage/checklist', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const body = parseBody(z.object({ index: z.number().int().min(0).max(50), value: z.boolean() }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => ({
      delta: { concepts: [setChecklistItem(findConcept(ws, param(req, 'id')), stage, body.index, body.value, now)] },
    }));
    res.json({ delta: out.delta });
  });

  r.post('/:id/stages/:stage/notes', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const body = parseBody(z.object({ notes: z.string().max(100_000) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const c = findConcept(ws, param(req, 'id'));
      const st = stageStatusOf(c, stage);
      return { delta: { concepts: [{ ...c, stageStatus: { ...c.stageStatus, [String(stage)]: { ...st, notes: body.notes } } }] } };
    });
    res.json({ delta: out.delta });
  });

  r.post('/:id/stages/:stage/artifacts', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const body = parseBody(artifactBody, req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => ({
      delta: { concepts: [addArtifact(findConcept(ws, param(req, 'id')), stage, { ...body, url: body.url ?? null }, now)] },
      activity: true,
    }));
    res.status(201).json({ delta: out.delta });
  });

  r.patch('/:id/stages/:stage/artifacts/:artifactId', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const body = parseBody(z.object({ verification }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const c = findConcept(ws, param(req, 'id'));
      const st = stageStatusOf(c, stage);
      const id = param(req, 'artifactId');
      if (!st.artifacts.some((a) => a.id === id)) throw new HttpError(404, 'Artifact not found.');
      const artifacts = st.artifacts.map((a) => (a.id === id ? { ...a, verification: body.verification } : a));
      return { delta: { concepts: [{ ...c, stageStatus: { ...c.stageStatus, [String(stage)]: { ...st, artifacts } } }] } };
    });
    res.json({ delta: out.delta });
  });

  r.delete('/:id/stages/:stage/artifacts/:artifactId', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const out = await mutate(ctx, userIdOf(req), (ws) => ({
      delta: { concepts: [removeArtifact(findConcept(ws, param(req, 'id')), stage, param(req, 'artifactId'))] },
    }));
    res.json({ delta: out.delta });
  });

  r.post('/:id/stages/:stage/complete', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const out = await mutate(ctx, userIdOf(req), (ws, now) => ({
      delta: { concepts: [completeStage(findConcept(ws, param(req, 'id')), stage, gateContext(ws), now)] },
      activity: true,
    }));
    res.json({ delta: out.delta });
  });

  r.post('/:id/stages/:stage/reopen', async (req, res) => {
    const stage = stageParam(param(req, 'stage'));
    const body = parseBody(z.object({ reason: z.string().trim().min(1).max(500) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => ({ delta: { concepts: [reopenStage(findConcept(ws, param(req, 'id')), stage, body.reason)] } }));
    res.json({ delta: out.delta });
  });

  // ----- Mastery: level claims are checked against evidence, never self-declared -----

  r.post('/:id/level-claim', async (req, res) => {
    const body = parseBody(z.object({ level: level.min(1) }), req.body);
    const out = await mutate(ctx, userIdOf(req), (ws, now) => {
      const c = findConcept(ws, param(req, 'id'));
      const mine = ws.evidence.filter((e) => e.conceptId === c.id);
      const result = checkLevelClaim(mine, body.level as Level);
      const synced = applyLevelUpdate(c, mine, now).concept;
      const event: LevelEvent = {
        at: now.toISOString(),
        kind: result.ok ? 'claim-confirmed' : 'claim-blocked',
        level: result.earned,
        effectiveLevel: synced.effectiveLevel,
        reason: result.ok
          ? `Claim for Level ${body.level} confirmed by evidence.`
          : `Claim for Level ${body.level} blocked: missing evidence for level(s) ${result.missingLevels.join(', ')}.`,
        evidenceId: null,
      };
      return { delta: { concepts: [{ ...synced, levelHistory: [...synced.levelHistory, event] }] }, result };
    });
    res.json({ delta: out.delta, result: out.result });
  });

  // ----- Content the learner adds or imports -----

  r.post('/:id/exercises', async (req, res) => {
    const body = parseBody(exerciseBody, req.body);
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const c = findConcept(ws, param(req, 'id'));
      const ex: Exercise = { ...body, id: uid('ex'), hints: body.hints as Exercise['hints'] };
      return { delta: { concepts: [{ ...c, exercises: [...c.exercises, ex] }] }, result: ex.id };
    });
    res.status(201).json({ delta: out.delta, id: out.result });
  });

  r.post('/:id/assessment/import', async (req, res) => {
    const body = parseBody(z.object({ raw: z.unknown(), practical: z.string().max(5000).optional() }), req.body);
    const v = validateOutput('quiz', body.raw);
    if (!v.ok) throw new HttpError(422, 'The pasted quiz does not match the schema.', { errors: v.errors });
    const bad = (v.data.questions as { options: string[]; correctIndex: number }[]).findIndex((q) => q.correctIndex >= q.options.length);
    if (bad >= 0) throw new HttpError(422, 'The pasted quiz does not match the schema.', { errors: [`questions.${bad}.correctIndex: out of range`] });
    const out = await mutate(ctx, userIdOf(req), (ws) => {
      const c = findConcept(ws, param(req, 'id'));
      const assessment: Assessment = {
        id: uid('as'),
        title: `${c.name} assessment`,
        questions: (v.data.questions as Omit<Assessment['questions'][number], 'id'>[]).map((q, i) => ({ ...q, id: `aq${i + 1}` })),
        practical: { title: 'Practical (AI-free)', prompt: body.practical ?? c.assessment?.practical.prompt ?? `Build or debug a small ${c.name} example without AI, notes or pasted code.`, timeBoxMin: 30 },
        passMark: 0.8,
      };
      return { delta: { concepts: [{ ...c, assessment }] } };
    });
    res.json({ delta: out.delta, warnings: ['Questions came from an AI tool: check each answer key before relying on the score.'] });
  });

  return r;
}

