import { FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import { GEMINI_CALL_TIMEOUT_MS, getGeminiModel, MAX_GEMINI_RETRIES } from '../config.ts';
import { LlmApiError, SimulatedLlmFailure } from './llmTypes.ts';
import { sanitizeErrorForClient } from './safety.ts';

export type GeminiErrorCategory =
  | 'quota_exhausted'
  | 'auth_error'
  | 'model_error'
  | 'invalid_model_output'
  | 'timeout'
  | 'network_error'
  | 'unknown';

export type SimulatedGeminiFailure = SimulatedLlmFailure;

export class GeminiApiError extends LlmApiError {
  declare category: GeminiErrorCategory;

  constructor(category: GeminiErrorCategory, message: string, retryable = false) {
    super('gemini', category, sanitizeErrorForClient(message), retryable);
    this.name = 'GeminiApiError';
    this.category = category;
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
  const msg = sanitizeErrorForClient(err);
  const lower = msg.toLowerCase();

  if (err instanceof Error && (err.name === 'AbortError' || lower.includes('abort') || lower.includes('timed out') || lower.includes('timeout'))) {
    return new GeminiApiError('timeout', 'Gemini API request timed out before completing.', true);
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    const retryMatch = /"retryDelay":"(\d+)s"/.exec(err instanceof Error ? err.message : String(err));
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
      `Gemini model/request error (${getGeminiModel()}): ${msg.slice(0, 220)}`,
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

export function validateModelToolCalls(
  rawCalls: Array<{ name?: unknown; args?: unknown; id?: unknown }> | undefined
): Array<{ name: string; args: Record<string, unknown>; id?: string }> {
  const out: Array<{ name: string; args: Record<string, unknown>; id?: string }> = [];
  for (const fc of rawCalls || []) {
    if (!fc || typeof fc.name !== 'string' || !fc.name.trim()) {
      throw new GeminiApiError(
        'invalid_model_output',
        'Model emitted a malformed tool call missing a valid string function name.',
        false
      );
    }
    const args = fc.args === undefined ? {} : fc.args;
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      throw new GeminiApiError(
        'invalid_model_output',
        `Model emitted malformed non-object tool arguments for '${fc.name}'.`,
        false
      );
    }
    out.push({
      name: fc.name.trim(),
      args: args as Record<string, unknown>,
      id: typeof fc.id === 'string' ? fc.id : undefined,
    });
  }
  return out;
}

async function executeWithTimeoutAndRetry<T>(
  timeoutMs: number,
  maxRetries: number,
  simulateFailure: SimulatedGeminiFailure | undefined,
  operation: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  if (simulateFailure && simulateFailure !== 'none') {
    if (simulateFailure === 'provider_unavailable') {
      throw new GeminiApiError('network_error', 'Simulated Gemini provider unavailable (HTTP 503).', false);
    }
    if (simulateFailure === 'quota_exhausted') {
      throw new GeminiApiError('quota_exhausted', 'Simulated 429 RESOURCE_EXHAUSTED quota exhaustion.', false);
    }
    if (simulateFailure === 'timeout') {
      throw new GeminiApiError('timeout', 'Simulated Gemini API request timeout (AbortSignal triggered).', false);
    }
    if (simulateFailure === 'auth_error') {
      throw new GeminiApiError('auth_error', 'Simulated 403 PERMISSION_DENIED authentication error.', false);
    }
    if (simulateFailure === 'invalid_model_output' || simulateFailure === 'empty_response') {
      throw new GeminiApiError(
        'invalid_model_output',
        simulateFailure === 'empty_response'
          ? 'Simulated empty response payload from model.'
          : 'Simulated invalid structured JSON output from model (failed schema validation).',
        false
      );
    }
    if (simulateFailure === 'malformed_tool_call') {
      throw new GeminiApiError(
        'invalid_model_output',
        'Simulated malformed function call payload from model (invalid tool args object).',
        false
      );
    }
  }

  let lastError: GeminiApiError | null = null;
  const boundedRetries = Math.max(0, Math.min(2, maxRetries));
  for (let attempt = 0; attempt <= boundedRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
    try {
      return await operation(controller.signal);
    } catch (err) {
      const classified = classifyGeminiError(err);
      lastError = classified;
      if (!classified.retryable || attempt >= boundedRetries) {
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
    params.timeoutMs ?? GEMINI_CALL_TIMEOUT_MS,
    params.maxRetries ?? MAX_GEMINI_RETRIES,
    params.simulateFailure,
    async (signal) => {
      const ai = getGeminiClient();
      const resp = await ai.models.generateContent({
        model: getGeminiModel(),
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
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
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
    params.timeoutMs ?? GEMINI_CALL_TIMEOUT_MS,
    MAX_GEMINI_RETRIES,
    params.simulateFailure,
    async (signal) => {
      const ai = getGeminiClient();
      const resp = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: params.contents as any,
        config: {
          systemInstruction: params.systemInstruction,
          tools: [{ functionDeclarations: params.functionDeclarations }],
          abortSignal: signal,
        },
      });
      const calls = validateModelToolCalls(resp.functionCalls as Array<{ name?: unknown; args?: unknown; id?: unknown }> | undefined);
      const text = (resp.text ?? '').trim();
      if (calls.length === 0 && !text) {
        throw new GeminiApiError('invalid_model_output', 'Model returned an empty response with zero tool calls and no text.', true);
      }
      const modelContent = resp.candidates?.[0]?.content || { role: 'model', parts: [{ text }] };
      return {
        functionCalls: calls,
        text,
        modelContent,
      };
    }
  );
}

export async function generateWebSearchGrounded(query: string): Promise<{
  summary: string;
  sources: Array<{ title: string; url: string }>;
}> {
  return executeWithTimeoutAndRetry(GEMINI_CALL_TIMEOUT_MS, MAX_GEMINI_RETRIES, undefined, async (signal) => {
    const ai = getGeminiClient();
    const resp = await ai.models.generateContent({
      model: getGeminiModel(),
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
