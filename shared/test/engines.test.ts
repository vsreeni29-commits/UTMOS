import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  applyRecoverySpread,
  buildEvidence,
  buildQueue,
  calibrationPoints,
  calibrationSummary,
  canComplete,
  checkLevelClaim,
  completeStage,
  computeRecovery,
  createCard,
  createConcept,
  delayedCheckEvidence,
  effectiveLevel,
  evidenceFromAttempt,
  buildAttempt,
  generatePlan,
  importDecomposition,
  recordEvidence,
  reviewCard,
  scheduleCard,
  submitAssessment,
  validateOutput,
  detectAnomalies,
  expandNode,
  RuleError,
  type Card,
  type Concept,
  type Evidence,
  type Settings,
  type Task,
} from '@utmos/shared';

const T0 = new Date('2026-03-01T09:00:00Z');
const settings: Settings = {
  dailyBudgetMin: 60,
  preferredTimes: ['07:30'],
  targetRetention: 0.9,
  aiStrictness: 'strict',
  theme: 'system',
  scheduler: 'fsrs',
  maxReviewsPerDay: 100,
  newCardsPerDay: 20,
  clockOffsetDays: 0,
  timezone: 'UTC',
  lastActiveAt: T0.toISOString(),
  defaultMode: 'new',
};
const opts = { targetRetention: 0.9, scheduler: 'fsrs' as const, timezone: 'UTC' };

function concept(name = 'HTTP'): Concept {
  return createConcept(
    { name, domain: 'Networking', conceptType: 'protocol', familiarity: 1, intendedUse: 'production', targetLevel: 4, importance: 4 },
    T0,
  );
}

function reviewedCard(conceptId: string, importance = 3): Card {
  let c = createCard({ conceptId, type: 'qa', front: 'Q', back: 'A', importance }, T0);
  c = reviewCard(c, 3, T0, opts).card; // first review
  c = reviewCard(c, 3, new Date(Date.parse(c.fsrs.due)), opts).card; // second
  return c;
}

describe('scheduler (FSRS-style)', () => {
  it('"again" shortens and "easy" lengthens the next interval', () => {
    const c = reviewedCard('c1');
    const prev = c.fsrs.intervalDays!;
    const at = new Date(Date.parse(c.fsrs.due));
    const again = scheduleCard(c, 1, at, opts);
    const good = scheduleCard(c, 3, at, opts);
    const easy = scheduleCard(c, 4, at, opts);
    expect(again.intervalDays).toBeLessThan(prev);
    expect(easy.intervalDays).toBeGreaterThan(prev);
    expect(easy.intervalDays).toBeGreaterThan(good.intervalDays);
    expect(again.fsrs.lapses).toBe(c.fsrs.lapses + 1);
  });

  it('higher importance shortens intervals (higher target retention)', () => {
    const lo = reviewedCard('c1', 1);
    const hi = { ...lo, importance: 5 };
    const at = new Date(Date.parse(lo.fsrs.due));
    expect(scheduleCard(hi, 3, at, opts).intervalDays).toBeLessThan(scheduleCard(lo, 3, at, opts).intervalDays);
  });

  it('SM-2 fallback also shortens on again and lengthens on easy', () => {
    const sm = { ...opts, scheduler: 'sm2' as const };
    let c = createCard({ conceptId: 'c', type: 'qa', front: 'q', back: 'a' }, T0);
    c = reviewCard(c, 3, T0, sm).card;
    c = reviewCard(c, 3, new Date(T0.getTime() + DAY_MS), sm).card;
    const at = new Date(Date.parse(c.fsrs.due));
    expect(scheduleCard(c, 1, at, sm).intervalDays).toBeLessThan(c.fsrs.intervalDays!);
    expect(scheduleCard(c, 4, at, sm).intervalDays).toBeGreaterThan(c.fsrs.intervalDays!);
  });

  it('procedural cards stay within the re-implementation drill window', () => {
    let c = createCard({ conceptId: 'c', type: 'implement', front: 'Implement X', back: '…' }, T0);
    expect(c.procedural).toBe(true);
    let at = T0;
    for (let i = 0; i < 8; i++) {
      const r = reviewCard(c, 4, at, opts);
      c = r.card;
      expect(r.log.scheduledDays).toBeGreaterThanOrEqual(3);
      expect(r.log.scheduledDays).toBeLessThanOrEqual(90);
      at = new Date(Date.parse(c.fsrs.due));
    }
  });

  it('queue orders by due date, then importance', () => {
    const mk = (id: string, dueDaysAgo: number, importance: number): Card => ({
      ...reviewedCard('c1', importance),
      id,
      fsrs: { ...reviewedCard('c1').fsrs, due: new Date(T0.getTime() - dueDaysAgo * DAY_MS).toISOString() },
    });
    const cards = [mk('a', 1, 1), mk('b', 3, 2), mk('c', 1, 5), mk('d', 3, 4)];
    const q = buildQueue(cards, T0, { timezone: 'UTC', maxReviews: 100, maxNew: 10 });
    expect(q.map((c) => c.id)).toEqual(['d', 'b', 'c', 'a']);
  });
});

describe('mastery engine', () => {
  const c = concept();
  const ev = (p: Partial<Parameters<typeof buildEvidence>[0]> & { type: Evidence['type'] }) =>
    buildEvidence({ conceptId: c.id, score: 1, passed: true, ...p }, T0);

  it('blocks Level 4 without AI-free implementation evidence and explains why', () => {
    const base = [ev({ type: 'quiz', score: 0.9 }), ev({ type: 'teachback', score: 0.8 }), ev({ type: 'lab', hintMax: 2 })];
    const r = checkLevelClaim(base, 4);
    expect(r.ok).toBe(false);
    expect(r.missingLevels).toEqual([4]);
    expect(r.reasons.join('\n')).toMatch(/AI-free implementation/);
  });

  it('H4 attempts are AI-assisted and excluded from Level 4+', () => {
    const ex = { id: 'x', rung: 5, title: 'From scratch', prompt: '', hints: ['', '', '', '', ''] as [string, string, string, string, string], timeBoxMin: 30 };
    const attempt = buildAttempt({ conceptId: c.id, exerciseId: 'x', rung: 5, hintMax: 4, prediction: '', predictionCorrect: null, pasted: false, passed: true, minutes: 20 }, T0);
    expect(attempt.aiAssisted).toBe(true);
    const e = evidenceFromAttempt(attempt, ex, { passesOwnTests: true })!;
    expect(e.aiAssisted).toBe(true);
    const base = [ev({ type: 'quiz', score: 0.9 }), ev({ type: 'teachback', score: 0.8 }), ev({ type: 'lab', hintMax: 2 }), e];
    expect(effectiveLevel(base).effective).toBe(3);
    expect(checkLevelClaim(base, 4).reasons.join(' ')).toMatch(/AI-assisted \(reached hint H4\)/);
    const indep = ev({ type: 'implementation', passesOwnTests: true });
    expect(effectiveLevel([...base, indep]).effective).toBe(4);
  });

  it('a failed 30-day delayed check lowers the effective level and creates remediation', () => {
    let con = concept();
    let all: Evidence[] = [];
    let tasks: Task[] = [];
    for (const p of [
      { type: 'quiz' as const, score: 0.9 },
      { type: 'teachback' as const, score: 0.8 },
    ]) {
      const e = buildEvidence({ conceptId: con.id, passed: true, ...p }, T0);
      const r = recordEvidence(con, all, tasks, e, T0);
      con = r.concept;
      all.push(e);
      tasks = [...tasks.filter((t) => !r.tasks.some((n) => n.id === t.id)), ...r.tasks];
    }
    expect(con.effectiveLevel).toBe(2);
    const check = tasks.find((t) => t.kind === 'delayed-check')!;
    expect(Date.parse(check.due) - T0.getTime()).toBe(30 * DAY_MS);
    const later = new Date(T0.getTime() + 31 * DAY_MS);
    const fail = delayedCheckEvidence(check, con, false, 0.3, later);
    const r = recordEvidence(con, all, tasks, fail, later);
    expect(r.concept.effectiveLevel).toBe(1);
    expect(r.concept.levelHistory.at(-1)!.kind).toBe('decay');
    expect(r.concept.levelHistory.length).toBeGreaterThan(1); // history kept
    expect(r.tasks.some((t) => t.kind === 'remediation' && t.stage === 12)).toBe(true);
    // a later pass restores
    const pass = delayedCheckEvidence(check, r.concept, true, 0.9, new Date(later.getTime() + 8 * DAY_MS));
    const r2 = recordEvidence(r.concept, [...all, fail], tasks, pass, new Date(later.getTime() + 8 * DAY_MS));
    expect(r2.concept.effectiveLevel).toBe(2);
  });

  it('calibration flags overconfidence', () => {
    const pts = calibrationPoints([
      ev({ type: 'quiz', score: 0.4, confidenceBefore: 5 }),
      ev({ type: 'quiz', score: 0.5, confidenceBefore: 4 }),
    ]);
    const s = calibrationSummary(pts);
    expect(s.verdict).toBe('overconfident');
    expect(s.gap).toBeGreaterThan(0.2);
  });
});

describe('lifecycle gates', () => {
  it('blocks stage completion without its artifact or check', () => {
    const c = concept();
    const ctx = { evidence: [], cards: [], reviewLogs: [] };
    expect(canComplete(c, 1, ctx).ok).toBe(false);
    expect(() => completeStage(c, 8, ctx, T0)).toThrow(RuleError);
  });

  it('routes failed assessments by error type', () => {
    const c = concept();
    const a = {
      id: 'a',
      title: 'A',
      passMark: 0.8,
      practical: { title: 'p', prompt: 'p', timeBoxMin: 30 },
      questions: [
        { id: 'q1', prompt: '', options: ['a', 'b'], correctIndex: 0, errorType: 'conceptual' as const, explanation: '' },
        { id: 'q2', prompt: '', options: ['a', 'b'], correctIndex: 0, errorType: 'implementation' as const, explanation: '' },
        { id: 'q3', prompt: '', options: ['a', 'b'], correctIndex: 0, errorType: 'retention' as const, explanation: '' },
      ],
    };
    const out = submitAssessment(c, a, { q1: 1, q2: 1, q3: 0 }, 4, T0);
    expect(out.passed).toBe(false);
    expect(out.routes.map((r) => r.stage).sort()).toEqual([4, 7]);
    expect(out.evidence.confidenceBefore).toBe(4);
    expect(out.concept.stageStatus['4'].reopenedReason).toMatch(/conceptual/);
  });
});

describe('decomposition', () => {
  const tcp = {
    concept: 'TCP handshake',
    summary: 'How TCP establishes a connection.',
    prerequisites: [
      { name: 'IP addressing', essential: true, why: 'Segments are carried in IP packets.' },
      { name: 'Ports', essential: true, why: 'Connections are identified by 4-tuples.' },
    ],
    nodes: [
      { name: 'SYN / SYN-ACK / ACK', dimension: 'internal mechanism', essential: true, objectives: ['Explain each segment'] },
      { name: 'Initial sequence numbers', dimension: 'internal mechanism', essential: true, objectives: [] },
      { name: 'SYN cookies', dimension: 'security', essential: false, objectives: [] },
    ],
    edges: [
      { from: 'IP addressing', to: 'SYN / SYN-ACK / ACK', type: 'prereq' },
      { from: 'Ports', to: 'SYN / SYN-ACK / ACK', type: 'prereq' },
      { from: 'SYN / SYN-ACK / ACK', to: 'SYN cookies', type: 'related' },
    ],
    misconceptions: ['The handshake encrypts the connection'],
    experiments: ['Capture a handshake in Wireshark'],
    sources: [
      { title: 'RFC 9293', url: 'https://www.rfc-editor.org/rfc/rfc9293', type: 'spec', authority: 'official' },
      { title: 'Some blog', url: null, type: 'blog', authority: 'unverified' },
    ],
  };

  it('valid JSON produces essential + optional nodes with prerequisite edges', () => {
    const v = validateOutput('decomposition', '```json\n' + JSON.stringify(tcp) + '\n```');
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const c = importDecomposition(concept('TCP handshake'), v.data, [], T0);
    const m = c.knowledgeMap!;
    expect(m.nodes.filter((n) => n.essential).length).toBeGreaterThan(0);
    expect(m.nodes.filter((n) => !n.essential).length).toBeGreaterThan(0);
    expect(m.edges.filter((e) => e.type === 'prereq').length).toBe(2);
  });

  it('rejects invented URLs and reports readable errors', () => {
    const bad = { ...tcp, sources: [{ title: 'x', url: null, type: 'blog', authority: 'official' }] };
    const v = validateOutput('decomposition', JSON.stringify(bad));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.errors.join(' ')).toMatch(/unverified/);
    expect(validateOutput('decomposition', 'not json').ok).toBe(false);
  });

  it('recursive expansion stops at nodes known at Level 2+', () => {
    const known = { ...concept('Ports'), effectiveLevel: 2 as const };
    const v = validateOutput('decomposition', tcp);
    if (!v.ok) throw new Error('invalid');
    const c = importDecomposition(concept('TCP handshake'), v.data, [known], T0);
    const ports = c.knowledgeMap!.nodes.find((n) => n.name === 'Ports')!;
    expect(ports.known).toBe(true);
    expect(() => expandNode(c, ports.id, T0)).toThrow(/Level 2/);
    const ip = c.knowledgeMap!.nodes.find((n) => n.name === 'IP addressing')!;
    const { parent, child } = expandNode(c, ip.id, T0);
    expect(child.parentId).toBe(c.id);
    expect(parent.prereqIds).toContain(child.id);
  });
});

describe('recovery protocol & routine', () => {
  function ws(cards: Card[], lastActive: Date) {
    return {
      settings: { ...settings, lastActiveAt: lastActive.toISOString() },
      concepts: [concept()],
      cards,
      evidence: [],
      reviewLogs: [],
      tasks: [],
      sessions: [],
      attempts: [],
      journal: [],
    };
  }

  it('returning after 10 days yields a capped daily load spread over days', () => {
    const cards = Array.from({ length: 120 }, (_, i) => ({ ...reviewedCard('c1', (i % 5) + 1), id: `k${i}` }));
    const now = new Date(T0.getTime() + 40 * DAY_MS);
    const w = ws(cards, new Date(now.getTime() - 10 * DAY_MS));
    const r = computeRecovery(w, now);
    expect(r.active).toBe(true);
    expect(r.dailyCap).toBe(24);
    expect(r.spreadDays).toBe(5);
    expect(r.schedule.every((d) => d.load <= r.dailyCap)).toBe(true);
    expect(r.message).not.toMatch(/120/);
    const plan = generatePlan({ ws: w, now, budgetMin: 60, mode: 'new' });
    expect(plan.steps[0].kind).toBe('reentry');
    expect(plan.dueCount).toBeLessThanOrEqual(r.dailyCap);
    const spread = applyRecoverySpread(w, now);
    expect(spread.length).toBe(120 - 24);
  });

  it('60-minute plan: reviews ≤ 15 min + one stage + 3-minute log', () => {
    const w = ws([reviewedCard('c1')], T0);
    w.cards[0] = { ...w.cards[0], fsrs: { ...w.cards[0].fsrs, due: T0.toISOString() } };
    const plan = generatePlan({ ws: w, now: T0, budgetMin: 60, mode: 'new' });
    expect(plan.steps.map((s) => s.kind)).toEqual(['review', 'stage', 'log']);
    expect(plan.totalMinutes).toBeLessThanOrEqual(60);
    const p120 = generatePlan({ ws: w, now: T0, budgetMin: 120, mode: 'implementation' });
    expect(p120.steps.some((s) => s.kind === 'teachback')).toBe(true);
    expect(p120.steps.some((s) => s.kind === 'debug' || s.kind === 'experiment')).toBe(true);
  });

  it('flags tutorial hell', () => {
    let c = concept();
    for (const s of ['1', '3', '4']) c = { ...c, stageStatus: { ...c.stageStatus, [s]: { ...c.stageStatus[s], state: 'complete' } } };
    const w = { ...ws([], T0), concepts: [c] };
    expect(detectAnomalies(w, T0).some((a) => a.kind === 'tutorial-hell')).toBe(true);
  });
});
