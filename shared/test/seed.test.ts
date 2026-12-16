import { describe, expect, it } from 'vitest';
import {
  seedWorkspace, TECHNIQUES, PROMPTS, SEED_REFERENCES, effectiveLevel, independenceProblem,
  generatePlan, detectAnomalies, dashboardSummary, toAnkiCsv, toIcs, vaultFiles, validateOutput, DEFAULT_ORCHESTRATION,
} from '@utmos/shared';

const now = new Date('2026-06-01T08:00:00Z');

describe('seed workspace', () => {
  const ws = seedWorkspace(now, 'Europe/London');

  it('has three fully-populated demo concepts', () => {
    for (const name of ['HTTP', 'Async programming in C#/.NET', 'Distributed systems architecture']) {
      const c = ws.concepts.find((x) => x.name === name)!;
      expect(c, name).toBeTruthy();
      expect(c.knowledgeMap!.nodes.length).toBeGreaterThan(8);
      expect(c.knowledgeMap!.edges.some((e) => e.type === 'prereq')).toBe(true);
      const cards = ws.cards.filter((k) => k.conceptId === c.id);
      expect(cards.length).toBeGreaterThanOrEqual(10);
      expect(cards.length).toBeLessThanOrEqual(15);
      expect(c.exercises.length).toBe(3);
      expect(c.assessment!.questions.length).toBeGreaterThanOrEqual(5);
      expect(c.effort!.hours).toBeGreaterThan(0);
      const ev = ws.evidence.filter((e) => e.conceptId === c.id);
      expect(new Set(ev.map((e) => e.level)).size).toBeGreaterThanOrEqual(2);
      expect(Object.keys(c.stagePlans)).toHaveLength(14);
      // stored effective level matches the mastery engine
      expect(c.effectiveLevel).toBe(effectiveLevel(ev).effective);
    }
  });

  it('demo shows an assisted (H4) attempt excluded from Level 4', () => {
    const http = ws.concepts.find((x) => x.name === 'HTTP')!;
    const impl = ws.evidence.find((e) => e.conceptId === http.id && e.type === 'implementation')!;
    expect(impl.aiAssisted).toBe(true);
    expect(independenceProblem(impl)).toMatch(/H4/);
    expect(http.effectiveLevel).toBe(2);
  });

  it('has review history and due cards, a plan and anomalies', () => {
    expect(ws.reviewLogs.length).toBeGreaterThan(30);
    const plan = generatePlan({ ws, now, budgetMin: 60, mode: 'new' });
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.recovery.active).toBe(false);
    const d = dashboardSummary(ws, now);
    expect(d.blocking.length).toBeGreaterThan(0);
    expect(detectAnomalies(ws, now).length).toBeGreaterThan(0);
  });

  it('every technique cites only seed references or marks them to verify', () => {
    const seedTexts = new Set(SEED_REFERENCES.map((r) => r.text));
    for (const t of TECHNIQUES) {
      expect(t.references.length).toBeGreaterThan(0);
      for (const r of t.references) {
        if (r.status === 'seed') expect(seedTexts.has(r.text), r.text).toBe(true);
        else expect(r.text).toMatch(/citation to verify/);
      }
    }
    expect(TECHNIQUES.find((t) => t.id === 'learning-styles')!.label).toBe('Not supported');
  });

  it('prompt library is complete and seeds valid JSON shapes', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(29);
    expect(PROMPTS.filter((p) => p.fullyWritten).map((p) => p.id).sort()).toEqual(['decomposition', 'socratic-tutor', 'teachback-examiner']);
    expect(DEFAULT_ORCHESTRATION).toHaveLength(14);
    for (const c of ws.concepts.filter((x) => x.knowledgeMap && x.isDemo && x.exercises.length)) {
      // seed maps themselves conform to the decomposition schema
      const m = c.knowledgeMap!;
      const v = validateOutput('decomposition', { concept: c.name, summary: m.summary, prerequisites: m.prerequisites, nodes: m.nodes, edges: [], misconceptions: m.misconceptions, experiments: m.experiments, sources: m.sources });
      expect(v.ok).toBe(true);
    }
  });

  it('exports Anki CSV, ICS and an Obsidian vault with wikilinks', () => {
    const csv = toAnkiCsv(ws.cards, ws.concepts);
    expect(csv.split('\n')[0]).toBe('#separator:Comma');
    const ics = toIcs(ws, now);
    expect(ics).toMatch(/BEGIN:VCALENDAR/);
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
    const files = vaultFiles(ws);
    const http = Object.entries(files).find(([k]) => k.endsWith('/HTTP.md'))!;
    expect(http[1]).toMatch(/\[\[DNS\]\]/);
  });
});
