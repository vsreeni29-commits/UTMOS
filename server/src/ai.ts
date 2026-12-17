/**
 * Optional server-side "Run here" for Prompt Bridge templates.
 *
 * Configuration comes only from the server environment and never reaches the browser:
 *   ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN)  — credential, read by the SDK itself
 *   UTMOS_AI_MODEL                               — Claude model ID to call (required to enable)
 *   UTMOS_AI_EFFORT                              — low | medium | high | xhigh | max (default high)
 *   UTMOS_AI_THINKING                            — 'adaptive' (default) or 'off' for models without adaptive thinking
 * When either the credential or the model is missing, "Run here" is disabled and the UI
 * falls back to copy/paste, which works with any tool.
 */
import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './http';

export interface AiRunInput {
  system: string;
  prompt: string;
}

export interface AiRunResult {
  text: string;
  model: string;
  fellBack: boolean;
}

export interface AiRunner {
  enabled: boolean;
  /** Human-readable reason when disabled. */
  reason: string;
  model: string | null;
  run(input: AiRunInput): Promise<AiRunResult>;
}

type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

function disabled(reason: string): AiRunner {
  return {
    enabled: false,
    reason,
    model: null,
    run: async () => {
      throw new HttpError(503, `Run here is unavailable: ${reason} Copy the prompt into your AI tool and paste the result back instead.`);
    },
  };
}

export function createAiRunner(env: NodeJS.ProcessEnv = process.env): AiRunner {
  if (env.UTMOS_AI_DISABLED === '1') return disabled('AI is turned off on this server.');
  const hasCredential = Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
  const model = env.UTMOS_AI_MODEL?.trim();
  if (!hasCredential) return disabled('no Anthropic credential is configured on the server.');
  if (!model) return disabled('no model is configured on the server (set UTMOS_AI_MODEL).');
  const effort: Effort = EFFORTS.includes(env.UTMOS_AI_EFFORT as Effort) ? (env.UTMOS_AI_EFFORT as Effort) : 'high';
  const adaptive = env.UTMOS_AI_THINKING !== 'off';
  const client = new Anthropic(); // resolves the credential from the environment

  return {
    enabled: true,
    reason: '',
    model,
    async run({ system, prompt }) {
      try {
        const stream = client.beta.messages.stream({
          model,
          max_tokens: 32000,
          ...(adaptive ? { thinking: { type: 'adaptive' as const }, output_config: { effort } } : {}),
          // If the model declines on policy grounds, let the API retry on its default fallback model.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system,
          messages: [{ role: 'user', content: prompt }],
        });
        const msg = await stream.finalMessage();
        if (msg.stop_reason === 'refusal') {
          throw new HttpError(422, 'The model declined this request. Rephrase the inputs, or run the prompt in another tool.');
        }
        const text = msg.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
        if (!text) throw new HttpError(502, 'The model returned no text. Try again.');
        const fellBack = msg.content.some((b) => b.type === 'fallback');
        const truncated = msg.stop_reason === 'max_tokens';
        return { text: truncated ? `${text}\n\n[Output was cut off at the length limit.]` : text, model: msg.model, fellBack };
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
          throw new HttpError(502, 'The AI provider rejected the server credential. Ask the administrator to check the server configuration.');
        }
        if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, 'The AI provider is rate-limiting requests. Try again in a minute.');
        if (err instanceof Anthropic.BadRequestError) throw new HttpError(502, `The AI provider rejected the request: ${err.message}`);
        if (err instanceof Anthropic.APIConnectionError) throw new HttpError(502, 'Could not reach the AI provider. Check the server network.');
        if (err instanceof Anthropic.APIError) throw new HttpError(502, `AI provider error (${err.status ?? 'unknown'}).`);
        throw err;
      }
    },
  };
}

export const AI_SYSTEM_PROMPT = `You are an assistant inside UTMOS, a learning system that measures what the learner can do without AI.
Follow the user's template exactly, in the role it gives you.
Never invent URLs, citations, version numbers or quotes. If you are not certain a source exists, give its title, set "url" to null and "authority" to "unverified".
Flag anything that depends on a specific tool, library or protocol version, and say which version you assumed.
When the template asks for JSON, reply with one JSON object only: no prose, no Markdown fences.`;
