import { FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import { GEMINI_MODEL } from '../config.ts';

export type GeminiErrorCategory =
  | 'quota_exhausted'
  | 'auth_error'
  | 'model_error'
  | 'invalid_model_output'
  | 'timeout'
  | 'network_error'
  | 'unknown';

export type SimulatedGeminiFailure = 'none' | 'quota_exhausted' | 'timeout' | 'auth_error' | 'invalid_model_output';

export class GeminiApiError extends Error {
  category: GeminiErrorCategory;
  retryable: boolean;

  constructor(category: GeminiErrorCategory, message: string, retryable = false) {
    super(message);
    this.name = 'GeminiApiError';
    this.category = category;
    this.retryable = retryable;
  }
}

let clientInstance: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiApiError('auth_error', 'GEMINI_API_KEY is not configured on the server.', false);
  }
  if (!clientInstance) {
    clientInstance = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return clientInstance;
}

export function classifyGeminiError(err: unknown): GeminiApiError {
  if (err instanceof GeminiApiError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (err instanceof Error && (err.name === 'AbortError' || lower.includes('abort') || lower.includes('timed out') || lower.includes('timeout'))) {
    return new GeminiApiError('timeout', 'Gemini API request timed out before completing.', true);
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    const retryMatch = /"retryDelay":"(\d+)s"/.exec(msg);
    const retrySec = retryMatch ? Number(retryMatch[1]) : 0;
    return new GeminiApiError(
      'quota_exhausted',
      'Gemini API quota exhausted (429 RESOURCE_EXHAUSTED). Please retry later or select a billing-enabled key in Settings > Secrets.',
      retrySec > 0 && retrySec <= 15
    );
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return new GeminiApiError(
      'auth_error',
      'Gemini API authentication failed (401/403). Verify GEMINI_API_KEY in server environment secrets.',
      false
    );
  }
  if (lower.includes('404') || lower.includes('not_found') || lower.includes('invalid argument') || lower.includes('400')) {
    return new GeminiApiError(
      'model_error',
      `Gemini model/request error (${GEMINI_MODEL}): ${msg.slice(0, 220)}`,
      false
    );
  }
  if (lower.includes('econnreset') || lower.includes('enotfound') || lower.includes('network') || lower.includes('fetch failed') || lower.includes('503')) {
    return new GeminiApiError('network_error', `Network/upstream error reaching Gemini API: ${msg.slice(0, 180)}`, true);
  }
  return new GeminiApiError('unknown', `Gemini API call failed: ${msg.slice(0, 220)}`, false);
}

function extractJsonPayload(rawText: string): string {
  const trimmed = (rawText || '').trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

async function executeWithTimeoutAndRetry<T>(
  timeoutMs: number,
  maxRetries: number,
  simulateFailure: SimulatedGeminiFailure | undefined,
  operation: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  if (simulateFailure && simulateFailure !== 'none') {
    if (simulateFailure === 'quota_exhausted') {
      throw new GeminiApiError('quota_exhausted', 'Simulated 429 RESOURCE_EXHAUSTED quota exhaustion.', false);
    }
    if (simulateFailure === 'timeout') {
      throw new GeminiApiError('timeout', 'Simulated Gemini API request timeout (AbortSignal triggered).', false);
    }
    if (simulateFailure === 'auth_error') {
      throw new GeminiApiError('auth_error', 'Simulated 403 PERMISSION_DENIED authentication error.', false);
    }
    if (simulateFailure === 'invalid_model_output') {
      throw new GeminiApiError(
        'invalid_model_output',
        'Simulated invalid structured JSON output from model (failed schema validation).',
        false
      );
    }
  }

  let lastError: GeminiApiError | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
    try {
      return await operation(controller.signal);
    } catch (err) {
      const classified = classifyGeminiError(err);
      lastError = classified;
      if (!classified.retryable || attempt >= maxRetries) {
        throw classified;
      }
      const waitMs = 600 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, waitMs));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new GeminiApiError('unknown', 'Gemini operation failed.');
}

export async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  timeoutMs?: number;
  maxRetries?: number;
  simulateFailure?: SimulatedGeminiFailure;
}): Promise<T> {
  return executeWithTimeoutAndRetry(
    params.timeoutMs ?? 20000,
    params.maxRetries ?? 1,
    params.simulateFailure,
    async (signal) => {
      const ai = getGeminiClient();
      const resp = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema as any,
          abortSignal: signal,
        },
      });
      const raw = extractJsonPayload(resp.text ?? '');
      if (!raw) {
        throw new GeminiApiError('invalid_model_output', 'Model returned an empty JSON payload.', true);
      }
      try {
        const parsed = JSON.parse(raw) as T;
        if (!parsed || typeof parsed !== 'object') {
          throw new GeminiApiError('invalid_model_output', 'Model returned non-object JSON payload.', true);
        }
        return parsed;
      } catch (parseErr) {
        if (parseErr instanceof GeminiApiError) throw parseErr;
        throw new GeminiApiError(
          'invalid_model_output',
          `Model returned malformed structured JSON: ${(parseErr as Error).message}`,
          true
        );
      }
    }
  );
}

export async function generateToolDecisionStep(params: {
  systemInstruction: string;
  contents: unknown[];
  functionDeclarations: FunctionDeclaration[];
  timeoutMs?: number;
  simulateFailure?: SimulatedGeminiFailure;
}): Promise<{
  functionCalls: Array<{ name: string; args: Record<string, unknown>; id?: string }>;
  text: string;
  modelContent: unknown;
}> {
  return executeWithTimeoutAndRetry(
    params.timeoutMs ?? 20000,
    1,
    params.simulateFailure,
    async (signal) => {
      const ai = getGeminiClient();
      const resp = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: params.contents as any,
        config: {
          systemInstruction: params.systemInstruction,
          tools: [{ functionDeclarations: params.functionDeclarations }],
          abortSignal: signal,
        },
      });
      const calls = (resp.functionCalls || []).map((fc) => ({
        name: fc.name || '',
        args: (fc.args || {}) as Record<string, unknown>,
        id: fc.id,
      }));
      const modelContent = resp.candidates?.[0]?.content || { role: 'model', parts: [{ text: resp.text || '' }] };
      return {
        functionCalls: calls,
        text: (resp.text ?? '').trim(),
        modelContent,
      };
    }
  );
}

export async function generateWebSearchGrounded(query: string): Promise<{
  summary: string;
  sources: Array<{ title: string; url: string }>;
}> {
  return executeWithTimeoutAndRetry(20000, 1, undefined, async (signal) => {
    const ai = getGeminiClient();
    const resp = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Search public official documentation for: ${query}. Summarize factual technical findings concisely and note clearly that this is external public information.`,
      config: {
        tools: [{ googleSearch: {} }],
        abortSignal: signal,
      },
    });
    const text = (resp.text ?? '').trim();
    const chunks = (resp.candidates?.[0]?.groundingMetadata?.groundingChunks || []) as Array<{
      web?: { title?: string; uri?: string };
    }>;
    const sources = chunks
      .filter((c) => c.web?.uri)
      .map((c) => ({ title: c.web?.title || 'External Reference', url: c.web?.uri || '' }))
      .slice(0, 4);
    return { summary: text, sources };
  });
}

export { Type };
