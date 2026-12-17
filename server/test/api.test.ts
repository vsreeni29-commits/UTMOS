import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  calibrationPoints,
  computeRecovery,
  nowFrom,
  type Concept,
  type Delta,
  type Workspace,
} from '@utmos/shared';
import type { AiRunner } from '../src/ai';
import { createApp } from '../src/app';
import { createDb, type Db } from '../src/db/index';
import { migrate } from '../src/db/migrations';

process.env.UTMOS_BCRYPT_ROUNDS = '4';
process.env.UTMOS_LOGIN_LIMIT = '1000';

let db: Db;
let app: ReturnType<typeof createApp>;
const calls: string[] = [];

const fakeAi: AiRunner = {
  enabled: true,
  reason: '',
  model: 'test-model',
  async run({ prompt }) {
    calls.push(prompt);
    return {
      text: JSON.stringify({
        concept: 'X',
        summary: 's',
        prerequisites: [],
        nodes: [{ name: 'Core idea', dimension: 'mechanism', essential: true, objectives: ['explain it'] }],
        edges: [],
        misconceptions: [],
        experiments: [],
        sources: [{ title: 'Some book', url: null, type: 'book', authority: 'unverified' }],
      }),
      model: 'test-model',
      fellBack: false,
    };
  },
};

beforeAll(async () => {
  // Set UTMOS_TEST_DATABASE_URL to run the same suite against a real PostgreSQL (its schema is wiped).
  const url = process.env.UTMOS_TEST_DATABASE_URL;
  db = url ? await createDb({ url }) : await createDb({ pgliteDir: 'memory', url: '' });
  if (url) {
    await db.query('drop schema public cascade');
    await db.query('create schema public');
  }
  await migrate(db);
  app = createApp({ db, ai: fakeAi });
});

afterAll(async () => {
  await db.close();
});

async function newUser(email: string, withDemo = true) {
  const agent = request.agent(app);
  const r = await agent.post('/api/auth/register').send({ email, password: 'correct horse battery', timezone: 'UTC', withDemo });
  expect(r.status).toBe(201);
  return agent;
}

async function workspace(agent: ReturnType<typeof request.agent>): Promise<Workspace> {
  const r = await agent.get('/api/workspace');
  expect(r.status).toBe(200);
  return r.body.workspace;
}

const byName = (ws: Workspace, name: string) => ws.concepts.find((c) => c.name === name)!;

describe('auth', () => {
  it('registers, seeds the demo workspace, and protects the API', async () => {
    const agent = await newUser('a@example.com');
    const me = await agent.get('/api/auth/me');
    expect(me.body.user.email).toBe('a@example.com');
    const ws = await workspace(agent);
    expect(ws.concepts.map((c) => c.name)).toEqual(expect.arrayContaining(['HTTP', 'Async programming in C#/.NET', 'Distributed systems architecture']));
    expect(ws.prompts.length).toBeGreaterThanOrEqual(29);
    expect(ws.orchestration).toHaveLength(14);

    const anon = await request(app).get('/api/workspace');
    expect(anon.status).toBe(401);

    const dup = await request(app).post('/api/auth/register').send({ email: 'a@example.com', password: 'another long password' });
    expect(dup.status).toBe(409);

    const bad = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'wrong password!!' });
    expect(bad.status).toBe(401);

    const ok = await request(app).post('/api/auth/login').send({ email: 'A@example.com', password: 'correct horse battery' });
    expect(ok.status).toBe(200);
    expect(ok.headers['set-cookie']?.[0]).toMatch(/utmos_sid=.*HttpOnly/i);

    await agent.post('/api/auth/logout').send({});
    expect((await agent.get('/api/workspace')).status).toBe(401);
  });

  it('refuses cross-site mutations and non-JSON bodies', async () => {
    const agent = await newUser('csrf@example.com', false);
    const cross = await agent.put('/api/settings').set('Origin', 'https://evil.example').send({ dailyBudgetMin: 30 });
    expect(cross.status).toBe(403);
    const form = await agent.put('/api/settings').type('form').send('dailyBudgetMin=30');
    expect(form.status).toBe(415);
  });

  it('keeps users isolated', async () => {
    const a = await newUser('iso-a@example.com', false);
    const b = await newUser('iso-b@example.com', false);
    const created = await a.post('/api/concepts').send({ name: 'Secret concept' });
    const id = created.body.id;
    expect((await b.patch(`/api/concepts/${id}`).send({ name: 'mine now' })).status).toBe(404);
    expect((await workspace(b)).concepts.some((c) => c.id === id)).toBe(false);
  });
});

describe('acceptance criteria (API level)', () => {
  it('#1 TCP handshake decomposition paste builds a map with essential/optional nodes and prereq edges', async () => {
    const agent = await newUser('tcp@example.com', false);
    const { body } = await agent.post('/api/concepts').send({ name: 'TCP handshake', domain: 'Networking', conceptType: 'protocol', targetLevel: 4 });
    const raw = '```json\n' + JSON.stringify({
      concept: 'TCP handshake',
      summary: 'How TCP opens a connection.',
      prerequisites: [{ name: 'IP addressing', essential: true, why: 'endpoints' }],
      nodes: [
        { name: 'SYN', dimension: 'mechanism', essential: true, objectives: ['explain SYN'] },
        { name: 'SYN-ACK', dimension: 'mechanism', essential: true, objectives: [] },
        { name: 'ACK', dimension: 'mechanism', essential: true, objectives: [] },
        { name: 'TCP Fast Open', dimension: 'variants', essential: false, objectives: [] },
      ],
      edges: [
        { from: 'SYN', to: 'SYN-ACK', type: 'prereq' },
        { from: 'SYN-ACK', to: 'ACK', type: 'prereq' },
        { from: 'TCP Fast Open', to: 'SYN', type: 'related' },
      ],
      misconceptions: ['The handshake carries no data'],
      experiments: ['Capture a handshake with tcpdump'],
      sources: [{ title: 'RFC 9293', url: 'https://www.rfc-editor.org/rfc/rfc9293', type: 'spec', authority: 'spec' }],
    }) + '\n```';
    const r = await agent.post(`/api/concepts/${body.id}/decomposition`).send({ raw });
    expect(r.status).toBe(200);
    const map = (r.body.delta as Delta).concepts![0].knowledgeMap!;
    expect(map.nodes.filter((n) => n.essential).length).toBeGreaterThanOrEqual(3);
    expect(map.nodes.some((n) => !n.essential)).toBe(true);
    expect(map.edges.filter((e) => e.type === 'prereq').length).toBeGreaterThanOrEqual(2);

    const invented = await agent.post(`/api/concepts/${body.id}/decomposition`).send({
      raw: { concept: 'x', nodes: [{ name: 'a', essential: true }], sources: [{ title: 'Made up', url: null, type: 'blog', authority: 'official' }] },
    });
    expect(invented.status).toBe(422);
    expect(invented.body.errors.join(' ')).toMatch(/unverified/);
  });

  it('#2 claiming Level 4 without AI-free implementation evidence is blocked with an explanation', async () => {
    const agent = await newUser('l4@example.com');
    const http = byName(await workspace(agent), 'HTTP');
    const r = await agent.post(`/api/concepts/${http.id}/level-claim`).send({ level: 4 });
    expect(r.status).toBe(200);
    expect(r.body.result.ok).toBe(false);
    expect(r.body.result.missingLevels).toContain(4);
    expect(r.body.result.reasons.join('\n')).toMatch(/AI|hint|independ/i);
    const c: Concept = r.body.delta.concepts[0];
    expect(c.levelHistory.at(-1)?.kind).toBe('claim-blocked');
    expect(c.effectiveLevel).toBeLessThan(4);
  });

  it('#3 an exercise solved with hint H4 is saved as AI-assisted and does not count toward Level 4+', async () => {
    const agent = await newUser('h4@example.com');
    const http = byName(await workspace(agent), 'HTTP');
    const ex = http.exercises.find((e) => e.rung === 5)!;
    const r = await agent.post(`/api/concepts/${http.id}/attempts`).send({
      exerciseId: ex.id, hintMax: 4, prediction: 'It returns 200', predictionCorrect: true, passed: true, minutes: 20, passesOwnTests: true,
    });
    expect(r.status).toBe(201);
    expect(r.body.aiAssisted).toBe(true);
    expect(r.body.countsTowardL4).toBe(false);
    const ev = (r.body.delta as Delta).evidence![0];
    expect(ev.aiAssisted).toBe(true);
    expect((r.body.delta as Delta).concepts![0].effectiveLevel).toBeLessThan(4);

    const noPrediction = await agent.post(`/api/concepts/${http.id}/attempts`).send({ exerciseId: http.exercises.find((e) => e.predictionPrompt)!.id, hintMax: 0, passed: true, minutes: 5 });
    expect(noPrediction.status).toBe(422);
  });

  it('#4 review: "again" shortens and "easy" lengthens the next interval', async () => {
    const agent = await newUser('review@example.com');
    const ws = await workspace(agent);
    const reviewed = ws.cards.filter((c) => c.fsrs.state === 'review');
    const [a, b] = [reviewed[0], reviewed[1]];
    const again = await agent.post(`/api/cards/${a.id}/review`).send({ rating: 1 });
    const easy = await agent.post(`/api/cards/${b.id}/review`).send({ rating: 4 });
    expect(again.status).toBe(200);
    expect(again.body.intervalDays).toBeLessThan(1);
    expect(easy.body.intervalDays).toBeGreaterThan(again.body.intervalDays);
    expect(easy.body.intervalDays).toBeGreaterThanOrEqual(1);
  });

  it('#5 after 10 days away the plan is a capped recovery, and accepting it spreads the backlog', async () => {
    const agent = await newUser('recovery@example.com');
    await agent.put('/api/settings').send({ clockOffsetDays: 10 });
    const ws = await workspace(agent);
    const plan = computeRecovery(ws, nowFrom(ws.settings));
    expect(plan.active).toBe(true);
    expect(plan.gapDays).toBeGreaterThanOrEqual(10);
    expect(plan.todayCardIds.length).toBeLessThanOrEqual(plan.dailyCap);
    expect(plan.message).not.toMatch(/overdue/i);
    const acc = await agent.post('/api/recovery/accept').send({});
    expect(acc.status).toBe(200);
    const after = await workspace(agent);
    expect(computeRecovery(after, nowFrom(after.settings)).active).toBe(false);
  });

  it('#6 an assessment with a confidence rating adds a calibration point', async () => {
    const agent = await newUser('calib@example.com');
    const ws = await workspace(agent);
    const http = byName(ws, 'HTTP');
    const before = calibrationPoints(ws.evidence.filter((e) => e.conceptId === http.id)).length;
    const missing = await agent.post(`/api/concepts/${http.id}/assessment`).send({ answers: {} });
    expect(missing.status).toBe(400);
    const answers = Object.fromEntries(http.assessment!.questions.map((q) => [q.id, (q.correctIndex + 1) % q.options.length]));
    const r = await agent.post(`/api/concepts/${http.id}/assessment`).send({ answers, confidence: 5 });
    expect(r.status).toBe(200);
    expect(r.body.passed).toBe(false);
    expect(r.body.routes.length).toBeGreaterThan(0);
    const after = await workspace(agent);
    const pts = calibrationPoints(after.evidence.filter((e) => e.conceptId === http.id));
    expect(pts.length).toBe(before + 1);
    expect(after.tasks.some((t) => t.kind === 'remediation' && t.conceptId === http.id)).toBe(true);
  });

  it('#7 a failed 30-day delayed check lowers the effective level and creates remediation', async () => {
    const agent = await newUser('decay@example.com');
    let ws = await workspace(agent);
    const asyncC = byName(ws, 'Async programming in C#/.NET');
    const levelBefore = asyncC.effectiveLevel;
    expect(levelBefore).toBeGreaterThanOrEqual(2);
    const check = ws.tasks.find((t) => t.kind === 'delayed-check' && t.conceptId === asyncC.id && !t.doneAt)!;
    expect(check).toBeTruthy();
    await agent.put('/api/settings').send({ clockOffsetDays: 31 });
    const r = await agent.post(`/api/tasks/${check.id}/delayed-check`).send({ passed: false, score: 0.3 });
    expect(r.status).toBe(200);
    expect(r.body.effectiveLevel).toBeLessThan(levelBefore);
    ws = await workspace(agent);
    const c = byName(ws, 'Async programming in C#/.NET');
    expect(c.levelHistory.at(-1)?.kind).toBe('decay');
    expect(c.levelHistory.length).toBeGreaterThan(asyncC.levelHistory.length); // history kept
    expect(ws.tasks.some((t) => t.kind === 'remediation' && t.conceptId === c.id && !t.doneAt)).toBe(true);
  });

  it('#8 export → reset → import restores the workspace exactly', async () => {
    const agent = await newUser('roundtrip@example.com');
    await agent.post('/api/settings/webhook-token').send({ enabled: true });
    const exp = await agent.get('/api/export');
    expect(exp.status).toBe(200);
    expect(exp.headers['content-disposition']).toMatch(/attachment/);
    const original = JSON.parse(exp.text) as Workspace;
    expect(original.settings.webhookToken).toBeNull();

    const reset = await agent.post('/api/reset').send({ withDemo: false });
    expect(reset.body.workspace.concepts).toHaveLength(0);

    const imp = await agent.post('/api/import').send({ workspace: original });
    expect(imp.status).toBe(200);
    const again = JSON.parse((await agent.get('/api/export')).text) as Workspace;
    const strip = (w: Workspace) => ({ ...w, exportedAt: '' });
    expect(strip(again)).toEqual(strip(original));

    const broken = await agent.post('/api/import').send({ workspace: { ...original, evidence: [{ ...original.evidence[0], conceptId: 'nope' }] } });
    expect(broken.status).toBe(422);
    expect(broken.body.errors.join(' ')).toMatch(/unknown conceptId/);
    const still = JSON.parse((await agent.get('/api/export')).text) as Workspace;
    expect(strip(still)).toEqual(strip(original));
  });
});

describe('stages and gates', () => {
  it('blocks stage completion without the required artifact, then allows it', async () => {
    const agent = await newUser('gates@example.com', false);
    const { body } = await agent.post('/api/concepts').send({ name: 'Bloom filters', conceptType: 'algorithm' });
    const id = body.id;
    const blocked = await agent.post(`/api/concepts/${id}/stages/1/complete`).send({});
    expect(blocked.status).toBe(422);
    expect(blocked.body.reasons.length).toBeGreaterThan(0);
    await agent.post(`/api/concepts/${id}/stages/1/artifacts`).send({ kind: 'note', title: 'Context note', content: 'Why bloom filters exist' });
    const ok = await agent.post(`/api/concepts/${id}/stages/1/complete`).send({});
    expect(ok.status).toBe(200);
    const locked = await agent.post(`/api/concepts/${id}/stages/8/start`).send({});
    expect(locked.status).toBe(422);
  });

  it('expands a map node into a child concept and stops at known concepts', async () => {
    const agent = await newUser('expand@example.com');
    const ws = await workspace(agent);
    const dist = byName(ws, 'Distributed systems architecture');
    const node = dist.knowledgeMap!.nodes.find((n) => !n.known && !n.expandedConceptId)!;
    const r = await agent.post(`/api/concepts/${dist.id}/expand`).send({ nodeId: node.id });
    expect(r.status).toBe(201);
    const child = (r.body.delta as Delta).concepts!.find((c) => c.id === r.body.id)!;
    expect(child.parentId).toBe(dist.id);
    const again = await agent.post(`/api/concepts/${dist.id}/expand`).send({ nodeId: node.id });
    expect(again.status).toBe(422);
  });

  it('deletes a concept with its evidence, cards and logs', async () => {
    const agent = await newUser('delete@example.com');
    const ws = await workspace(agent);
    const http = byName(ws, 'HTTP');
    const r = await agent.delete(`/api/concepts/${http.id}`);
    expect(r.status).toBe(200);
    const after = await workspace(agent);
    expect(after.concepts.some((c) => c.id === http.id)).toBe(false);
    expect(after.evidence.some((e) => e.conceptId === http.id)).toBe(false);
    expect(after.cards.some((c) => c.conceptId === http.id)).toBe(false);
    expect(after.concepts.every((c) => !c.prereqIds.includes(http.id))).toBe(true);
  });
});

describe('integrations', () => {
  it('webhook creates journal entries but never evidence', async () => {
    const agent = await newUser('hook@example.com');
    const tok = await agent.post('/api/settings/webhook-token').send({ enabled: true });
    const token = (tok.body.delta as Delta).settings!.webhookToken!;
    const before = await workspace(agent);
    const r = await request(app).post(`/api/hooks/${token}`).send({ type: 'session-log', text: 'Did 30 minutes of reviews', title: 'From n8n' });
    expect(r.status).toBe(202);
    expect(r.body.status).toBe('journaled');
    const evil = await request(app).post(`/api/hooks/${token}`).send({ type: 'evidence', level: 7 });
    expect(evil.status).toBe(422);
    const after = await workspace(agent);
    expect(after.journal.length).toBe(before.journal.length + 1);
    expect(after.evidence.length).toBe(before.evidence.length);
    expect(after.webhookEvents.map((e) => e.status)).toEqual(['journaled', 'rejected']);
    expect((await request(app).post('/api/hooks/not-a-token').send({})).status).toBe(404);
  });

  it('exports Anki CSV, an .ics calendar and an Obsidian vault zip', async () => {
    const agent = await newUser('files@example.com');
    const csv = await agent.get('/api/export/anki.csv');
    expect(csv.text).toMatch(/^#separator:Comma/);
    const ics = await agent.get('/api/export/calendar.ics');
    expect(ics.text).toMatch(/BEGIN:VCALENDAR/);
    const zip = await agent.get('/api/export/obsidian.zip').buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect((zip.body as Buffer).subarray(0, 2).toString()).toBe('PK');
  });

  it('Run here respects AI-free stages and validates output', async () => {
    const agent = await newUser('ai@example.com');
    const locked = await agent.post('/api/ai/run').send({ promptId: 'coding-challenge', stage: 8, vars: { concept: 'HTTP' } });
    expect(locked.status).toBe(423);
    const ok = await agent.post('/api/ai/run').send({ promptId: 'decomposition', vars: { concept: 'TCP handshake' } });
    expect(ok.status).toBe(200);
    expect(ok.body.validation.ok).toBe(true);
    expect(calls.at(-1)).toContain('TCP handshake');
  });
});
