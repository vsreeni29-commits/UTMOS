/**
 * Decomposition engine — concept + diagnostic → dependency-aware knowledge map.
 * Recursive expansion turns any unfamiliar node into its own concept and stops at nodes
 * the learner already knows at Level 2 or above.
 */
import { initialCoverage } from '../content/coverage';
import { STAGES } from '../content/stages';
import type {
  Concept,
  ConceptType,
  Depth,
  DiagnosticQuestion,
  DiagnosticResult,
  IntendedUse,
  KnowledgeMap,
  Level,
  MapEdge,
  MapNode,
  StageId,
  StagePlan,
} from '../types';
import { fillTemplate, uid } from '../util';
import type { DecompositionOutput } from '../validation';
import { initialStageStatus } from './lifecycle';

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function knownConceptNames(concepts: Concept[]): Set<string> {
  return new Set(concepts.filter((c) => c.effectiveLevel >= 2).map((c) => norm(c.name)));
}

/** Convert validated decomposition JSON into a knowledge map with stable node ids. */
export function buildKnowledgeMap(out: DecompositionOutput, existing: Concept[], now: Date): KnowledgeMap {
  const known = knownConceptNames(existing);
  const warnings: string[] = [];
  const byName = new Map<string, MapNode>();
  const add = (name: string, dimension: string, essential: boolean, objectives: string[]): MapNode => {
    const key = norm(name);
    const prev = byName.get(key);
    if (prev) {
      prev.essential = prev.essential || essential;
      return prev;
    }
    const node: MapNode = { id: uid('n'), name: name.trim(), dimension, essential, objectives, known: known.has(key), expandedConceptId: null };
    byName.set(key, node);
    return node;
  };
  for (const p of out.prerequisites) add(p.name, 'prerequisites', p.essential, p.why ? [p.why] : []);
  for (const n of out.nodes) add(n.name, n.dimension, n.essential, n.objectives);
  const edges: MapEdge[] = [];
  const seen = new Set<string>();
  for (const e of out.edges) {
    let from = byName.get(norm(e.from));
    let to = byName.get(norm(e.to));
    if (!from) {
      warnings.push(`Edge references unknown node "${e.from}" — added as an optional node.`);
      from = add(e.from, 'unknown', false, []);
    }
    if (!to) {
      warnings.push(`Edge references unknown node "${e.to}" — added as an optional node.`);
      to = add(e.to, 'unknown', false, []);
    }
    if (from.id === to.id) continue;
    const k = `${from.id}>${to.id}>${e.type}`;
    if (seen.has(k)) continue;
    seen.add(k);
    edges.push({ from: from.id, to: to.id, type: e.type });
  }
  const unverified = out.sources.filter((s) => s.authority === 'unverified' || !s.url).length;
  if (unverified) warnings.push(`${unverified} source(s) are unverified — confirm them before relying on them.`);
  return {
    summary: out.summary,
    prerequisites: out.prerequisites,
    nodes: [...byName.values()],
    edges,
    misconceptions: out.misconceptions,
    experiments: out.experiments,
    sources: out.sources,
    importedAt: now.toISOString(),
    aiAssisted: true,
    verification: { checkedDocs: false, reproduced: false, crossChecked: false, versionNoted: '' },
    warnings,
  };
}

/** Layer index for a layered (left→right) DAG layout using prerequisite edges. Cycles are broken. */
export function mapLayers(map: Pick<KnowledgeMap, 'nodes' | 'edges'>): Map<string, number> {
  const layer = new Map<string, number>(map.nodes.map((n) => [n.id, n.dimension === 'prerequisites' ? 0 : 1]));
  const prereq = map.edges.filter((e) => e.type === 'prereq');
  for (let i = 0; i < map.nodes.length; i++) {
    let changed = false;
    for (const e of prereq) {
      const lf = layer.get(e.from) ?? 0;
      const lt = layer.get(e.to) ?? 0;
      if (lt <= lf && lf + 1 < map.nodes.length + 1) {
        layer.set(e.to, lf + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return layer;
}

export function canExpand(node: MapNode): { ok: boolean; reason: string } {
  if (node.known) return { ok: false, reason: 'Already known at Level 2+ — expansion stops here.' };
  if (node.expandedConceptId) return { ok: false, reason: 'Already expanded into its own concept.' };
  return { ok: true, reason: '' };
}

// ---------- Concept factory ----------

export interface IntakeInput {
  name: string;
  domain: string;
  conceptType: ConceptType;
  familiarity: number;
  intendedUse: IntendedUse;
  targetLevel: Level;
  importance: number;
  objective?: string;
  parentId?: string | null;
}

export function genericStagePlans(conceptName: string): Record<string, StagePlan> {
  return Object.fromEntries(
    STAGES.map((s) => [String(s.id), { activities: s.activities.map((a) => fillTemplate(a, { concept: conceptName })) }]),
  );
}

export function createConcept(input: IntakeInput, now: Date): Concept {
  return {
    id: uid('c'),
    name: input.name.trim(),
    domain: input.domain.trim() || 'General',
    parentId: input.parentId ?? null,
    prereqIds: [],
    relatedIds: [],
    objective:
      input.objective?.trim() ||
      `Reach Level ${input.targetLevel} on ${input.name.trim()} for ${input.intendedUse === 'architecture' ? 'architecture decisions' : input.intendedUse}.`,
    targetLevel: input.targetLevel,
    effectiveLevel: 0,
    levelHistory: [],
    stageStatus: initialStageStatus(),
    misconceptions: [],
    gaps: [],
    importance: Math.max(1, Math.min(5, Math.round(input.importance))),
    timeInvested: 0,
    createdAt: now.toISOString(),
    conceptType: input.conceptType,
    intendedUse: input.intendedUse,
    familiarity: input.familiarity,
    status: 'active',
    currentStage: 0,
    knowledgeMap: null,
    diagnosticQuestions: genericDiagnostic(input.name.trim()),
    diagnostic: null,
    stagePlans: genericStagePlans(input.name.trim()),
    exercises: [],
    assessment: null,
    effort: null,
    coverage: initialCoverage(input.conceptType),
  };
}

// ---------- Diagnostic ----------

const SELF = ['No idea', 'Vaguely', 'Yes, roughly', 'Yes, I could teach it'];

/** Generic self-probe diagnostic used until a concept-specific one is imported via the Prompt Bridge. */
export function genericDiagnostic(concept: string): DiagnosticQuestion[] {
  const q = (id: string, prompt: string, probes: DiagnosticQuestion['probes']): DiagnosticQuestion => ({
    id,
    prompt,
    options: SELF,
    optionScores: [0, 1, 2, 3],
    probes,
  });
  return [
    q('g1', `Without looking anything up: can you state what problem ${concept} solves?`, 'core'),
    q('g2', `Can you name the main components or moving parts of ${concept}?`, 'core'),
    q('g3', `Can you name the prerequisites you would need to understand ${concept} deeply — and do you know them?`, 'prerequisite'),
    q('g4', `Could you sketch how ${concept} works internally, step by step?`, 'core'),
    q('g5', `Can you name a common misconception about ${concept} and why it is wrong?`, 'misconception'),
    q('g6', `Have you used ${concept} in working code or a real system and debugged a problem with it?`, 'core'),
  ];
}

export function depthFromScore(score: number): { depth: Depth; startStage: StageId } {
  if (score < 0.4) return { depth: 'foundations', startStage: 1 };
  if (score < 0.75) return { depth: 'core', startStage: 3 };
  return { depth: 'advanced', startStage: 4 };
}

export function scoreDiagnostic(questions: DiagnosticQuestion[], answers: Record<string, number>, now: Date): DiagnosticResult {
  let total = 0;
  let max = 0;
  const weak: string[] = [];
  const misc: string[] = [];
  for (const q of questions) {
    const a = answers[q.id];
    if (q.optionScores) {
      const best = Math.max(...q.optionScores);
      const got = a == null ? 0 : (q.optionScores[a] ?? 0);
      total += got;
      max += best;
      const weakAns = got / best < 0.5;
      if (weakAns && q.probes === 'prerequisite') weak.push(q.prereq ?? q.prompt);
      if (weakAns && q.probes === 'misconception') misc.push(q.prompt);
    } else if (q.correctIndex != null) {
      max += 1;
      const right = a === q.correctIndex;
      if (right) total += 1;
      if (!right && q.probes === 'prerequisite') weak.push(q.prereq ?? q.prompt);
      if (!right && q.probes === 'misconception') misc.push(q.explanation ?? q.prompt);
    }
  }
  const score = max ? total / max : 0;
  const { depth, startStage } = depthFromScore(score);
  return { takenAt: now.toISOString(), score: Math.round(score * 100) / 100, depth, startStage, weakPrereqs: weak, misconceptionsHit: misc, answers };
}

/** Coverage dimensions to emphasise for a starting depth. */
export function depthEmphasis(depth: Depth): string[] {
  if (depth === 'foundations') return ['definition', 'purpose', 'problem solved', 'terminology', 'prerequisites', 'examples'];
  if (depth === 'core') return ['internal mechanism', 'components', 'data flow', 'failure modes', 'misconceptions'];
  return ['trade-offs', 'performance', 'edge cases', 'production concerns', 'advanced extensions'];
}
