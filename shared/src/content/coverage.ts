import type { ConceptType, CoverageState } from '../types';

export const COVERAGE_DIMENSIONS = [
  'definition',
  'purpose',
  'problem solved',
  'history',
  'prerequisites',
  'terminology',
  'first principles',
  'components',
  'internal mechanism',
  'lifecycle',
  'data flow',
  'control flow',
  'state transitions',
  'protocols & standards',
  'math',
  'algorithms',
  'examples',
  'applications',
  'alternatives',
  'trade-offs',
  'performance',
  'scalability',
  'security',
  'failure modes',
  'edge cases',
  'debugging',
  'testing',
  'misconceptions',
  'best practices',
  'anti-patterns',
  'production concerns',
  'related concepts',
  'advanced extensions',
] as const;

/** Dimensions that are usually irrelevant for a concept type (auto-marked n/a, learner can re-enable). */
const NOT_RELEVANT: Record<ConceptType, string[]> = {
  protocol: ['math'],
  'language-feature': ['math', 'protocols & standards', 'history'],
  algorithm: ['protocols & standards', 'lifecycle', 'production concerns'],
  architecture: ['math', 'control flow'],
  tool: ['math', 'algorithms', 'state transitions', 'protocols & standards', 'first principles'],
  theory: ['production concerns', 'debugging', 'anti-patterns', 'testing'],
  general: [],
};

export const CONCEPT_TYPE_LABEL: Record<ConceptType, string> = {
  protocol: 'Protocol / standard',
  'language-feature': 'Language or runtime feature',
  algorithm: 'Algorithm / data structure',
  architecture: 'Architecture / system design',
  tool: 'Tool / platform',
  theory: 'Theory / model',
  general: 'General',
};

export function initialCoverage(type: ConceptType): Record<string, CoverageState> {
  const skip = new Set(NOT_RELEVANT[type] ?? []);
  return Object.fromEntries(COVERAGE_DIMENSIONS.map((d) => [d, skip.has(d) ? 'na' : 'todo']));
}

export function coverageProgress(cov: Record<string, CoverageState>): { covered: number; relevant: number } {
  const vals = Object.values(cov);
  return { covered: vals.filter((v) => v === 'covered').length, relevant: vals.filter((v) => v !== 'na').length };
}
