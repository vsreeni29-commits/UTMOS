/**
 * Output schemas for the Prompt Bridge "Paste result" box, plus request schemas.
 * Validation errors are rendered verbatim to the learner, so they are kept readable.
 */
import { z } from 'zod';
import type { OutputSchemaId } from './types';

const nonEmpty = z.string().trim().min(1, 'must not be empty');

export const decompositionSchema = z
  .object({
    concept: nonEmpty,
    summary: z.string().default(''),
    prerequisites: z
      .array(z.object({ name: nonEmpty, essential: z.boolean(), why: z.string().default('') }))
      .default([]),
    nodes: z
      .array(
        z.object({
          name: nonEmpty,
          dimension: z.string().default('general'),
          essential: z.boolean(),
          objectives: z.array(z.string()).default([]),
        }),
      )
      .min(1, 'needs at least one node'),
    edges: z
      .array(z.object({ from: nonEmpty, to: nonEmpty, type: z.enum(['prereq', 'related']) }))
      .default([]),
    misconceptions: z.array(z.string()).default([]),
    experiments: z.array(z.string()).default([]),
    sources: z
      .array(
        z.object({
          title: nonEmpty,
          url: z.union([z.string().url('must be a valid URL or null'), z.null()]),
          type: z.string().default('unknown'),
          authority: z.string().default('unverified'),
        }),
      )
      .default([]),
  })
  .superRefine((d, ctx) => {
    if (!d.nodes.some((n) => n.essential))
      ctx.addIssue({ code: 'custom', path: ['nodes'], message: 'at least one node must be essential' });
    d.sources.forEach((s, i) => {
      if (s.url === null && s.authority !== 'unverified')
        ctx.addIssue({ code: 'custom', path: ['sources', i, 'authority'], message: 'sources without a URL must have authority "unverified"' });
      if (s.url && !/^https?:\/\//i.test(s.url))
        ctx.addIssue({ code: 'custom', path: ['sources', i, 'url'], message: 'URL must start with http(s)://' });
    });
  });
export type DecompositionOutput = z.infer<typeof decompositionSchema>;

export const diagnosticSchema = z.object({
  concept: z.string().optional(),
  questions: z
    .array(
      z.object({
        prompt: nonEmpty,
        options: z.array(nonEmpty).min(2).max(6),
        correctIndex: z.number().int().min(0),
        probes: z.enum(['prerequisite', 'misconception', 'core']),
        prereq: z.string().optional(),
        explanation: z.string().optional(),
      }),
    )
    .min(5, 'a diagnostic needs 5–8 questions')
    .max(8, 'a diagnostic needs 5–8 questions'),
}).superRefine((d, ctx) => {
  d.questions.forEach((q, i) => {
    if (q.correctIndex >= q.options.length)
      ctx.addIssue({ code: 'custom', path: ['questions', i, 'correctIndex'], message: 'correctIndex is out of range' });
  });
});

export const CARD_TYPES = ['qa', 'predict', 'explain', 'diagram', 'implement', 'debug'] as const;
export const flashcardsSchema = z.object({
  cards: z
    .array(
      z.object({
        type: z.enum(CARD_TYPES).default('qa'),
        front: nonEmpty,
        back: nonEmpty,
        importance: z.number().int().min(1).max(5).default(3),
      }),
    )
    .min(1)
    .max(60),
});

const score04 = z.number().min(0).max(4);
export const teachbackSchema = z.object({
  scores: z.object({
    accuracy: score04,
    mechanism: score04,
    completeness: score04,
    clarity: score04,
    misconceptions: score04,
  }),
  weakSentence: z.string().default(''),
  followUpQuestion: z.string().default(''),
  misconceptionsFound: z.array(z.string()).default([]),
  summary: z.string().default(''),
});

export const quizSchema = z.object({
  questions: z
    .array(
      z.object({
        prompt: nonEmpty,
        options: z.array(nonEmpty).min(2).max(6),
        correctIndex: z.number().int().min(0),
        errorType: z.enum(['conceptual', 'implementation', 'retention']).default('conceptual'),
        explanation: z.string().default(''),
        concept: z.string().optional(),
      }),
    )
    .min(1),
});

export const OUTPUT_SCHEMAS: Record<OutputSchemaId, z.ZodType> = {
  decomposition: decompositionSchema,
  diagnostic: diagnosticSchema,
  flashcards: flashcardsSchema,
  teachback: teachbackSchema,
  quiz: quizSchema,
};

/** Pull the first JSON object out of model output (handles ```json fences and prose around it). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new Error('No JSON object found. Paste only the JSON the model returned.');
  }
}

export type ValidationResult<T> = { ok: true; data: T; warnings: string[] } | { ok: false; errors: string[] };

export function formatIssues(err: z.ZodError): string[] {
  return err.issues.map((i) => `${i.path.length ? i.path.join('.') : '(root)'}: ${i.message}`);
}

export function validateOutput(schema: OutputSchemaId, raw: string | unknown): ValidationResult<any> {
  let value: unknown;
  try {
    value = typeof raw === 'string' ? extractJson(raw) : raw;
  } catch (e) {
    return { ok: false, errors: [`Invalid JSON: ${(e as Error).message}`] };
  }
  const res = OUTPUT_SCHEMAS[schema].safeParse(value);
  if (!res.success) return { ok: false, errors: formatIssues(res.error) };
  const warnings: string[] = [];
  if (schema === 'decomposition') {
    const d = res.data as DecompositionOutput;
    const unverified = d.sources.filter((s) => s.authority === 'unverified').length;
    if (unverified) warnings.push(`${unverified} source(s) marked unverified — confirm before relying on them.`);
  }
  return { ok: true, data: res.data, warnings };
}
