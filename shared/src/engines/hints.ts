/**
 * Hint ladder + practice ladder engine.
 * Records the highest hint used. Any attempt that reached H4 or H5 is tagged "assisted"
 * and cannot count as evidence for Level 4 or above.
 */
import type { Attempt, Evidence, EvidenceType, Exercise, Level } from '../types';
import { uid } from '../util';

export const HINT_LEVELS = [
  { h: 0, code: 'H0', name: 'No hint', description: 'Work it out unaided.' },
  { h: 1, code: 'H1', name: 'Clarifying question', description: 'A question that reframes the problem.' },
  { h: 2, code: 'H2', name: 'Which concept applies', description: 'Names the idea you need, not how to use it.' },
  { h: 3, code: 'H3', name: 'Conceptual hint', description: 'Explains the principle behind the step.' },
  { h: 4, code: 'H4', name: 'Pseudo-code / partial solution', description: 'Marks the attempt as assisted.' },
  { h: 5, code: 'H5', name: 'Full solution', description: 'Marks the attempt as assisted.' },
] as const;

export const ASSISTED_HINT = 4;

export function isAssistedHint(hintMax: number): boolean {
  return hintMax >= ASSISTED_HINT;
}

/** Hints must be revealed in order: you can only open the next rung. */
export function nextHint(current: number): number {
  return Math.min(5, Math.max(0, current) + 1);
}

export type Support = 'full' | 'partial' | 'none';
export interface Rung {
  index: number;
  name: string;
  support: Support;
  evidenceType: EvidenceType | null;
  level: Level | null;
  description: string;
}

export const PRACTICE_RUNGS: Rung[] = [
  { index: 0, name: 'Observe a worked example', support: 'full', evidenceType: null, level: null, description: 'Study a complete worked example.' },
  { index: 1, name: 'Explain each step', support: 'full', evidenceType: null, level: null, description: 'Self-explain why each step is there.' },
  { index: 2, name: 'Predict the output', support: 'full', evidenceType: null, level: null, description: 'Commit to a prediction before running.' },
  { index: 3, name: 'Modify', support: 'partial', evidenceType: 'lab', level: 3, description: 'Change working code to meet a new requirement.' },
  { index: 4, name: 'Complete partial code', support: 'partial', evidenceType: 'lab', level: 3, description: 'Fill in the missing pieces of a skeleton.' },
  { index: 5, name: 'Implement from scratch', support: 'none', evidenceType: 'implementation', level: 4, description: 'Blank file, no AI, your own tests.' },
  { index: 6, name: 'Inject failures', support: 'none', evidenceType: 'debug', level: 5, description: 'Break it deliberately and observe.' },
  { index: 7, name: 'Debug unaided', support: 'none', evidenceType: 'debug', level: 5, description: 'Diagnose a fault within a time box.' },
  { index: 8, name: 'Optimize', support: 'none', evidenceType: 'optimization', level: 5, description: 'Measure, change, measure again.' },
  { index: 9, name: 'Compare alternatives', support: 'none', evidenceType: null, level: null, description: 'Implement or analyse two approaches side by side.' },
  { index: 10, name: 'Apply to an unfamiliar scenario', support: 'none', evidenceType: 'transfer', level: 7, description: 'Use the idea where you have not seen it used.' },
  { index: 11, name: 'Build a production-style project', support: 'none', evidenceType: 'implementation', level: 4, description: 'Tests, logging, failure handling, docs.' },
  { index: 12, name: 'Explain trade-offs', support: 'none', evidenceType: 'adr', level: 6, description: 'Write a decision record with alternatives.' },
  { index: 13, name: 'Review someone else’s implementation', support: 'none', evidenceType: null, level: null, description: 'Find defects and risks in code you did not write.' },
];

export function supportFor(rung: number): Support {
  return PRACTICE_RUNGS[Math.max(0, Math.min(13, rung))].support;
}

export interface AttemptInput {
  conceptId: string;
  exerciseId: string;
  rung: number;
  hintMax: number;
  prediction: string;
  predictionCorrect: boolean | null;
  pasted: boolean;
  passed: boolean;
  minutes: number;
  notes?: string;
  aiUsed?: boolean;
}

/** Normalise an attempt: hint ≥ H4 or declared AI use => aiAssisted. */
export function buildAttempt(input: AttemptInput, now: Date): Attempt {
  const hintMax = Math.max(0, Math.min(5, Math.round(input.hintMax)));
  return {
    id: uid('at'),
    conceptId: input.conceptId,
    exerciseId: input.exerciseId,
    rung: input.rung,
    hintMax,
    aiAssisted: Boolean(input.aiUsed) || isAssistedHint(hintMax),
    prediction: input.prediction,
    predictionCorrect: input.predictionCorrect,
    pasted: input.pasted,
    passed: input.passed,
    minutes: Math.max(0, Math.round(input.minutes)),
    date: now.toISOString(),
    notes: input.notes ?? '',
    evidenceId: null,
  };
}

export interface AttemptEvidenceExtras {
  passesOwnTests?: boolean;
  improvementPct?: number | null;
  alternativesConsidered?: number;
  selfScore?: number; // 0..4 for ADR rubric review
  artifactRef?: string | null;
}

/** Evidence produced by a practice attempt (null for practice-only rungs or failed attempts). */
export function evidenceFromAttempt(
  attempt: Attempt,
  exercise: Exercise,
  extras: AttemptEvidenceExtras = {},
): Evidence | null {
  const rung = PRACTICE_RUNGS[exercise.rung];
  if (!rung?.evidenceType || !rung.level) return null;
  if (!attempt.passed && rung.evidenceType !== 'debug') return null;
  return {
    id: uid('ev'),
    conceptId: attempt.conceptId,
    level: rung.level,
    type: rung.evidenceType,
    artifactRef: extras.artifactRef ?? `attempt:${attempt.id}`,
    score: attempt.passed ? (rung.evidenceType === 'adr' ? (extras.selfScore ?? 0) / 4 : 1) : 0,
    rubric: rung.evidenceType === 'adr' && extras.selfScore != null ? { 'architectural judgment': extras.selfScore } : {},
    hintMax: attempt.hintMax,
    aiAssisted: attempt.aiAssisted,
    confidenceBefore: null,
    date: attempt.date,
    passed: attempt.passed,
    pasted: attempt.pasted,
    passesOwnTests: extras.passesOwnTests ?? false,
    withinTimeBox: attempt.minutes > 0 && attempt.minutes <= exercise.timeBoxMin,
    improvementPct: extras.improvementPct ?? null,
    alternativesConsidered: extras.alternativesConsidered ?? 0,
    source: 'exercise',
    notes: `${exercise.title} (rung ${exercise.rung}: ${rung.name})`,
  };
}

export function predictionAccuracy(attempts: Attempt[]): { n: number; correct: number; rate: number | null } {
  const judged = attempts.filter((a) => a.predictionCorrect != null);
  const correct = judged.filter((a) => a.predictionCorrect).length;
  return { n: judged.length, correct, rate: judged.length ? correct / judged.length : null };
}
