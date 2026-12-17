/**
 * Browser stand-in for server/src/ai.ts (pages build only). "Run here" needs a server to keep
 * the API key secret, so the browser-only build never calls a model: prompts work by copy and paste.
 */
import { HttpError } from '../../../server/src/http';

export const AI_SYSTEM_PROMPT = '';

export const BROWSER_AI_REASON = 'this version runs entirely in your browser, with no server to keep an API key secret.';

export function createAiRunner() {
  return {
    enabled: false,
    reason: BROWSER_AI_REASON,
    model: null,
    run: async (): Promise<never> => {
      throw new HttpError(503, `Run here is unavailable: ${BROWSER_AI_REASON} Copy the prompt into your AI tool and paste the result back instead.`);
    },
  };
}
