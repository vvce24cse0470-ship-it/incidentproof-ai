import { FunctionDeclaration } from '@google/genai';
import {
  DEFAULT_OPENROUTER_MODEL,
  getOpenRouterBaseUrl,
  getOpenRouterCallTimeoutMs,
  getOpenRouterModel,
  isFreeOpenRouterModel,
  MAX_OPENROUTER_RETRIES,
} from '../config.ts';
import {
  LlmApiError,
  LlmErrorCategory,
  OpenRouterHealthDetails,
  SimulatedLlmFailure,
  ToolDecisionStepResult,
  ValidatedToolCall,
} from './llmTypes.ts';
import { sanitizeErrorForClient } from './safety.ts';
import {
  AGENT_FUNCTION_DECLARATIONS,
  ALLOWED_TOOL_NAMES,
  AllowlistedToolName,
  hasPrototypePollutionKey,
  validateToolArgs,
} from './toolSchemas.ts';

export class OpenRouterApiError extends LlmApiError {
  constructor(category: LlmErrorCategory, message: string, retryable = false) {
    super('openrouter', category, sanitizeErrorForClient(message), retryable);
    this.name = 'OpenRouterApiError';
  }
}

export interface OpenRouterChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
  tool_call_id?: string;
  name?: string;
}

export interface OpenRouterToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function extractJsonPayload(rawText: string): string {
  const trimmed = (rawText || '').trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

export function assertFreeOpenRouterModel(model: string): void {
  if (!isFreeOpenRouterModel(model)) {
    throw new OpenRouterApiError(
      'model_error',
      `Model '${model}' is blocked by free-model policy. Configure '${DEFAULT_OPENROUTER_MODEL}' or a ':free' variant; paid routing/fallback is disabled.`,
      false
    );
  }
}

export function convertGeminiSchemaToJsonSchema(schema: unknown): Record<string, unknown> {
  if (!isPlainObject(schema)) {
    return { type: 'object', properties: {} };
  }
  const out: Record<string, unknown> = {};

  if (typeof schema.type === 'string') {
    const lowerType = schema.type.trim().toLowerCase();
    if (lowerType && lowerType !== 'type_unspecified') {
      out.type = lowerType;
    }
  }
  if (typeof schema.description === 'string') {
    out.description = schema.description;
  }
  if (Array.isArray(schema.enum)) {
    out.enum = [...schema.enum];
  }
  if (Array.isArray(schema.required)) {
    out.required = schema.required.filter((r): r is string => typeof r === 'string');
  }
  if (isPlainObject(schema.properties)) {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      props[k] = convertGeminiSchemaToJsonSchema(v);
    }
    out.properties = props;
  }
  if (schema.items !== undefined) {
    out.items = convertGeminiSchemaToJsonSchema(schema.items);
  }
  if (typeof schema.additionalProperties === 'boolean') {
    out.additionalProperties = schema.additionalProperties;
  }
  return out;
}

export function convertFunctionDeclarationsToOpenRouterTools(
  declarations: FunctionDeclaration[]
): OpenRouterToolDefinition[] {
  return declarations
    .filter((d) => typeof d.name === 'string' && d.name.trim().length > 0)
    .map((d) => ({
      type: 'function',
      function: {
        name: d.name!.trim(),
        description: d.description || '',
        parameters: convertGeminiSchemaToJsonSchema(d.parameters),
      },
    }));
}

export function convertGeminiContentsToOpenRouterMessages(
  systemInstruction: string,
  contents: unknown[]
): OpenRouterChatMessage[] {
  const messages: OpenRouterChatMessage[] = [];
  if (systemInstruction && systemInstruction.trim()) {
    messages.push({ role: 'system', content: systemInstruction.trim() });
  }

  let fallbackCallCounter = 0;
  const pendingIdsByName = new Map<string, string[]>();

  for (const item of contents || []) {
    if (!isPlainObject(item)) continue;

    // Support already-normalized OpenAI-style messages if passed directly
    if (!Array.isArray(item.parts)) {
      const role = typeof item.role === 'string' ? item.role : 'user';
      if (role === 'tool') {
        messages.push({
          role: 'tool',
          content: typeof item.content === 'string' ? item.content : JSON.stringify(item.content ?? {}),
          ...(typeof item.tool_call_id === 'string' ? { tool_call_id: item.tool_call_id } : {}),
          ...(typeof item.name === 'string' ? { name: item.name } : {}),
        });
      } else if (role === 'assistant' || role === 'model') {
        const normalizedCalls = Array.isArray(item.tool_calls)
          ? (item.tool_calls as Array<Record<string, unknown>>).map((tc) => {
              const fn = isPlainObject(tc.function) ? tc.function : {};
              const name = typeof fn.name === 'string' ? fn.name : '';
              const rawArgs = fn.arguments;
              const argStr = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? {});
              const id = typeof tc.id === 'string' && tc.id.trim() ? tc.id.trim() : `call_norm_${++fallbackCallCounter}`;
              return { id, type: 'function' as const, function: { name, arguments: argStr } };
            })
          : undefined;
        messages.push({
          role: 'assistant',
          content: typeof item.content === 'string' ? item.content : null,
          ...(normalizedCalls && normalizedCalls.length > 0 ? { tool_calls: normalizedCalls } : {}),
        });
      } else if (role === 'system') {
        messages.push({
          role: 'system',
          content: typeof item.content === 'string' ? item.content : '',
        });
      } else {
        messages.push({
          role: 'user',
          content: typeof item.content === 'string' ? item.content : '',
        });
      }
      continue;
    }

    const rawRole = typeof item.role === 'string' ? item.role : 'user';
    const parts = item.parts as Array<Record<string, unknown>>;

    if (rawRole === 'model' || rawRole === 'assistant') {
      const textSegments: string[] = [];
      const toolCalls: NonNullable<OpenRouterChatMessage['tool_calls']> = [];

      for (const part of parts) {
        if (!isPlainObject(part)) continue;
        if (part.thought === true) continue;
        if (typeof part.text === 'string' && part.text.trim()) {
          textSegments.push(part.text);
        }
        if (isPlainObject(part.functionCall)) {
          const fc = part.functionCall;
          const name = typeof fc.name === 'string' ? fc.name.trim() : '';
          if (!name) continue;
          const args = isPlainObject(fc.args) ? fc.args : {};
          const callId =
            typeof fc.id === 'string' && fc.id.trim() ? fc.id.trim() : `call_or_${++fallbackCallCounter}`;
          const queue = pendingIdsByName.get(name) || [];
          queue.push(callId);
          pendingIdsByName.set(name, queue);
          toolCalls.push({
            id: callId,
            type: 'function',
            function: {
              name,
              arguments: JSON.stringify(args),
            },
          });
        }
      }

      if (textSegments.length > 0 || toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          content: textSegments.length > 0 ? textSegments.join('\n') : null,
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        });
      }
      continue;
    }

    if (rawRole === 'system') {
      const sysText = parts
        .filter((p) => isPlainObject(p) && typeof p.text === 'string')
        .map((p) => String(p.text))
        .join('\n')
        .trim();
      if (sysText) {
        messages.push({ role: 'system', content: sysText });
      }
      continue;
    }

    const userTextSegments: string[] = [];
    const toolMessages: OpenRouterChatMessage[] = [];

    for (const part of parts) {
      if (!isPlainObject(part)) continue;
      if (typeof part.text === 'string' && part.text.trim()) {
        userTextSegments.push(part.text);
      }
      if (isPlainObject(part.functionResponse)) {
        const fr = part.functionResponse;
        const toolName = typeof fr.name === 'string' ? fr.name.trim() : '';
        const serializedContent =
          typeof fr.response === 'string' ? fr.response : JSON.stringify(fr.response ?? {});
        let callId = typeof fr.id === 'string' && fr.id.trim() ? fr.id.trim() : '';
        if (!callId && toolName) {
          const queue = pendingIdsByName.get(toolName);
          if (queue && queue.length > 0) {
            callId = queue.shift()!;
          }
        }
        if (!callId) {
          callId = `call_resp_${++fallbackCallCounter}`;
        }
        toolMessages.push({
          role: 'tool',
          tool_call_id: callId,
          ...(toolName ? { name: toolName } : {}),
          content: serializedContent,
        });
      }
    }

    if (toolMessages.length > 0) {
      messages.push(...toolMessages);
    }
    if (userTextSegments.length > 0) {
      messages.push({
        role: 'user',
        content: userTextSegments.join('\n'),
      });
    }
  }

  return messages;
}

function validateArgsAgainstDeclaration(
  decl: FunctionDeclaration | undefined,
  toolName: string,
  args: Record<string, unknown>
): void {
  if (!decl || !isPlainObject(decl.parameters) || !isPlainObject(decl.parameters.properties)) {
    return;
  }
  const props = decl.parameters.properties as Record<string, Record<string, unknown>>;
  if (Array.isArray(decl.parameters.required)) {
    for (const reqKey of decl.parameters.required) {
      if (typeof reqKey === 'string' && (args[reqKey] === undefined || args[reqKey] === null || args[reqKey] === '')) {
        if (reqKey !== 'reason') {
          throw new OpenRouterApiError(
            'invalid_tool_call',
            `Tool '${toolName}' missing required argument '${reqKey}'.`,
            false
          );
        }
      }
    }
  }

  for (const [key, val] of Object.entries(args)) {
    if (val === undefined) continue;
    const propSchema = props[key];
    if (!propSchema || typeof propSchema.type !== 'string') continue;
    const expectedType = propSchema.type.trim().toUpperCase();
    if (expectedType === 'STRING' && typeof val !== 'string') {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `Invalid argument '${key}' for '${toolName}': expected string, got ${typeof val}.`,
        false
      );
    }
    if (expectedType === 'INTEGER' && (typeof val !== 'number' || !Number.isInteger(val))) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `Invalid argument '${key}' for '${toolName}': expected integer.`,
        false
      );
    }
    if (expectedType === 'NUMBER' && (typeof val !== 'number' || !Number.isFinite(val))) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `Invalid argument '${key}' for '${toolName}': expected finite number.`,
        false
      );
    }
    if (expectedType === 'BOOLEAN' && typeof val !== 'boolean') {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `Invalid argument '${key}' for '${toolName}': expected boolean.`,
        false
      );
    }
    if (expectedType === 'ARRAY' && !Array.isArray(val)) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `Invalid argument '${key}' for '${toolName}': expected array.`,
        false
      );
    }
    if (expectedType === 'OBJECT' && !isPlainObject(val)) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `Invalid argument '${key}' for '${toolName}': expected object.`,
        false
      );
    }
  }
}

export function validateOpenRouterToolCalls(
  rawToolCalls: unknown,
  functionDeclarations: FunctionDeclaration[] = AGENT_FUNCTION_DECLARATIONS
): ValidatedToolCall[] {
  if (rawToolCalls === undefined || rawToolCalls === null) {
    return [];
  }
  if (!Array.isArray(rawToolCalls)) {
    throw new OpenRouterApiError(
      'invalid_tool_call',
      'OpenRouter returned malformed non-array tool_calls payload.',
      false
    );
  }

  const declMap = new Map<string, FunctionDeclaration>();
  for (const d of functionDeclarations) {
    if (d.name) declMap.set(d.name, d);
  }

  const out: ValidatedToolCall[] = [];
  for (let idx = 0; idx < rawToolCalls.length; idx++) {
    const rawTc = rawToolCalls[idx];
    if (!isPlainObject(rawTc) || !isPlainObject(rawTc.function)) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        'OpenRouter emitted a malformed tool call missing function object.',
        false
      );
    }
    const rawName = rawTc.function.name;
    if (typeof rawName !== 'string' || !rawName.trim()) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        'OpenRouter emitted a tool call missing a valid non-empty string name.',
        false
      );
    }
    const cleanName = rawName.trim();
    if (!ALLOWED_TOOL_NAMES.includes(cleanName as AllowlistedToolName)) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `Model requested disallowed tool '${cleanName}' outside the backend allowlist.`,
        false
      );
    }

    let parsedArgs: unknown = rawTc.function.arguments;
    if (parsedArgs === undefined || parsedArgs === null || parsedArgs === '') {
      parsedArgs = {};
    } else if (typeof parsedArgs === 'string') {
      try {
        parsedArgs = JSON.parse(parsedArgs);
      } catch {
        throw new OpenRouterApiError(
          'invalid_tool_call',
          `OpenRouter emitted unparseable JSON arguments string for tool '${cleanName}'.`,
          false
        );
      }
    }

    if (!isPlainObject(parsedArgs)) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `OpenRouter emitted malformed non-object tool arguments for '${cleanName}'.`,
        false
      );
    }
    if (hasPrototypePollutionKey(parsedArgs)) {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        `OpenRouter emitted prohibited prototype-pollution key in tool '${cleanName}' arguments.`,
        false
      );
    }

    validateArgsAgainstDeclaration(declMap.get(cleanName), cleanName, parsedArgs);
    const schemaCheck = validateToolArgs(cleanName, parsedArgs);
    if (schemaCheck.valid === false) {
      throw new OpenRouterApiError('invalid_tool_call', schemaCheck.error, false);
    }

    const callId =
      typeof rawTc.id === 'string' && rawTc.id.trim() ? rawTc.id.trim() : `call_or_${idx + 1}`;

    out.push({
      name: cleanName,
      args: parsedArgs,
      id: callId,
    });
  }

  return out;
}

export function classifyOpenRouterError(err: unknown, model = getOpenRouterModel()): OpenRouterApiError {
  if (err instanceof OpenRouterApiError) return err;
  const msg = sanitizeErrorForClient(err);
  const lower = msg.toLowerCase();

  if (
    (err instanceof Error && err.name === 'AbortError') ||
    lower.includes('abort') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return new OpenRouterApiError('timeout', `OpenRouter request (${model}) timed out before completing.`, true);
  }
  if (
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('rate-limited') ||
    lower.includes('too many requests') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted')
  ) {
    return new OpenRouterApiError(
      'quota_exhausted',
      `OpenRouter free-model rate limit or quota reached (429). Retry shortly or inspect provider status.`,
      true
    );
  }
  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid api key') ||
    lower.includes('user not found') ||
    lower.includes('authentication')
  ) {
    return new OpenRouterApiError(
      'auth_error',
      'OpenRouter authentication failed (401/403). Verify OPENROUTER_API_KEY in server environment variables.',
      false
    );
  }
  if (
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('provider unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('service unavailable')
  ) {
    return new OpenRouterApiError(
      'provider_unavailable',
      `OpenRouter upstream provider temporarily unavailable: ${msg.slice(0, 180)}`,
      true
    );
  }
  if (
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('ehostunreach') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('socket')
  ) {
    return new OpenRouterApiError(
      'network_error',
      `Network error reaching OpenRouter API: ${msg.slice(0, 180)}`,
      true
    );
  }
  if (
    lower.includes('404') ||
    lower.includes('400') ||
    lower.includes('no endpoints found') ||
    lower.includes('not a valid model') ||
    lower.includes('model_error') ||
    lower.includes('paid')
  ) {
    return new OpenRouterApiError(
      'model_error',
      `OpenRouter model/request error (${model}): ${msg.slice(0, 220)}`,
      false
    );
  }
  return new OpenRouterApiError('unknown', `OpenRouter API call failed: ${msg.slice(0, 220)}`, false);
}

function getApiKeyOrThrow(): string {
  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (!apiKey) {
    throw new OpenRouterApiError(
      'auth_error',
      'OPENROUTER_API_KEY is not configured in server environment.',
      false
    );
  }
  return apiKey;
}

async function executeOpenRouterWithTimeoutAndRetry<T>(
  timeoutMs: number,
  maxRetries: number,
  simulateFailure: SimulatedLlmFailure | undefined,
  operation: (signal: AbortSignal, apiKey: string, model: string, baseUrl: string) => Promise<T>
): Promise<T> {
  if (simulateFailure && simulateFailure !== 'none') {
    if (simulateFailure === 'provider_unavailable') {
      throw new OpenRouterApiError(
        'provider_unavailable',
        'Simulated OpenRouter upstream provider unavailable (HTTP 503).',
        false
      );
    }
    if (simulateFailure === 'quota_exhausted') {
      throw new OpenRouterApiError(
        'quota_exhausted',
        'Simulated 429 OpenRouter free-model rate-limit / quota exhaustion.',
        false
      );
    }
    if (simulateFailure === 'timeout') {
      throw new OpenRouterApiError(
        'timeout',
        'Simulated OpenRouter API request timeout (AbortSignal triggered).',
        false
      );
    }
    if (simulateFailure === 'auth_error') {
      throw new OpenRouterApiError(
        'auth_error',
        'Simulated 401/403 OpenRouter authentication failure.',
        false
      );
    }
    if (simulateFailure === 'invalid_model_output' || simulateFailure === 'empty_response') {
      throw new OpenRouterApiError(
        'invalid_model_output',
        simulateFailure === 'empty_response'
          ? 'Simulated empty response payload from OpenRouter model.'
          : 'Simulated invalid structured JSON output from OpenRouter model.',
        false
      );
    }
    if (simulateFailure === 'malformed_tool_call') {
      throw new OpenRouterApiError(
        'invalid_tool_call',
        'Simulated malformed tool call payload from OpenRouter model.',
        false
      );
    }
  }

  const baseUrl = getOpenRouterBaseUrl();
  const model = getOpenRouterModel();
  assertFreeOpenRouterModel(model);
  const apiKey = getApiKeyOrThrow();

  let lastError: OpenRouterApiError | null = null;
  const boundedRetries = Math.max(0, Math.min(2, maxRetries));
  for (let attempt = 0; attempt <= boundedRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
    try {
      return await operation(controller.signal, apiKey, model, baseUrl);
    } catch (err) {
      const classified = classifyOpenRouterError(err, model);
      lastError = classified;
      if (!classified.retryable || attempt >= boundedRetries) {
        throw classified;
      }
      const baseWait = classified.category === 'quota_exhausted' ? 1200 : 500;
      const waitMs = Math.min(4000, baseWait * Math.pow(2, attempt));
      await new Promise((r) => setTimeout(r, waitMs));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new OpenRouterApiError('unknown', 'OpenRouter operation failed.');
}

interface OpenRouterCompletionChoice {
  message?: {
    role?: unknown;
    content?: unknown;
    tool_calls?: unknown;
  };
  finish_reason?: unknown;
}

interface OpenRouterCompletionResponse {
  id?: string;
  model?: string;
  choices?: OpenRouterCompletionChoice[];
  error?: {
    message?: unknown;
    code?: unknown;
  };
}

async function callOpenRouterChatCompletions(params: {
  baseUrl: string;
  apiKey: string;
  body: Record<string, unknown>;
  signal: AbortSignal;
}): Promise<OpenRouterCompletionResponse> {
  const resp = await fetch(`${params.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://incidentproof-ai.local',
      'X-Title': 'IncidentProof AI',
    },
    body: JSON.stringify(params.body),
    signal: params.signal,
  });

  const rawBody = await resp.text();
  let parsed: OpenRouterCompletionResponse | null = null;
  try {
    parsed = rawBody ? (JSON.parse(rawBody) as OpenRouterCompletionResponse) : null;
  } catch {
    if (!resp.ok) {
      if (resp.status === 401 || resp.status === 403) {
        throw new OpenRouterApiError(
          'auth_error',
          `OpenRouter authentication error (HTTP ${resp.status}).`,
          false
        );
      }
      if (resp.status === 429) {
        throw new OpenRouterApiError(
          'quota_exhausted',
          'OpenRouter rate limit exceeded (HTTP 429).',
          true
        );
      }
      throw new OpenRouterApiError(
        resp.status >= 500 ? 'provider_unavailable' : 'model_error',
        `OpenRouter HTTP ${resp.status}: ${rawBody.slice(0, 200)}`,
        resp.status >= 500
      );
    }
    throw new OpenRouterApiError('invalid_model_output', 'OpenRouter returned invalid non-JSON HTTP response.', true);
  }

  const errObj = parsed && isPlainObject(parsed.error) ? parsed.error : null;
  const errMsg =
    (errObj && typeof errObj.message === 'string' && errObj.message) ||
    `HTTP ${resp.status} ${resp.statusText}`;
  const errCode = errObj && (typeof errObj.code === 'number' || typeof errObj.code === 'string')
    ? Number(errObj.code)
    : resp.status;

  if (!resp.ok || errObj) {
    if (resp.status === 401 || resp.status === 403 || errCode === 401 || errCode === 403) {
      throw new OpenRouterApiError(
        'auth_error',
        `OpenRouter authentication failed (${resp.status || errCode}): ${errMsg}`,
        false
      );
    }
    if (resp.status === 429 || errCode === 429) {
      throw new OpenRouterApiError(
        'quota_exhausted',
        `OpenRouter free-model rate limit reached (429): ${errMsg}`,
        true
      );
    }
    if (resp.status === 400 || resp.status === 404 || errCode === 400 || errCode === 404) {
      throw new OpenRouterApiError('model_error', `OpenRouter model/request error (${resp.status || errCode}): ${errMsg}`, false);
    }
    if (resp.status >= 500 || errCode >= 500) {
      throw new OpenRouterApiError(
        'provider_unavailable',
        `OpenRouter server error (${resp.status || errCode}): ${errMsg}`,
        true
      );
    }
    throw new OpenRouterApiError('model_error', errMsg, false);
  }

  if (!parsed || !Array.isArray(parsed.choices) || parsed.choices.length === 0) {
    throw new OpenRouterApiError(
      'invalid_model_output',
      'OpenRouter returned an empty response with no choices.',
      true
    );
  }

  return parsed;
}

export async function openrouterGenerateStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  timeoutMs?: number;
  maxRetries?: number;
  simulateFailure?: SimulatedLlmFailure;
}): Promise<T> {
  const jsonSchema = convertGeminiSchemaToJsonSchema(params.responseSchema);

  return executeOpenRouterWithTimeoutAndRetry(
    params.timeoutMs ?? getOpenRouterCallTimeoutMs(),
    params.maxRetries ?? MAX_OPENROUTER_RETRIES,
    params.simulateFailure,
    async (signal, apiKey, model, baseUrl) => {
      const messages: OpenRouterChatMessage[] = [
        {
          role: 'system',
          content: `${params.systemInstruction}\n\nRespond strictly with a single valid JSON object (no markdown fences, no prose) matching this JSON Schema:\n${JSON.stringify(jsonSchema)}`,
        },
        { role: 'user', content: params.prompt },
      ];

      let data: OpenRouterCompletionResponse;
      try {
        data = await callOpenRouterChatCompletions({
          baseUrl,
          apiKey,
          signal,
          body: {
            model,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages,
          },
        });
      } catch (err) {
        // Some free-tier models routed by openrouter/free reject response_format=json_object with HTTP 400
        if (
          err instanceof OpenRouterApiError &&
          err.category === 'model_error' &&
          /response_format|json_object|structured|unsupported/i.test(err.message)
        ) {
          data = await callOpenRouterChatCompletions({
            baseUrl,
            apiKey,
            signal,
            body: {
              model,
              temperature: 0,
              messages,
            },
          });
        } else {
          throw err;
        }
      }

      const msg = data.choices?.[0]?.message;
      const content = msg && typeof msg.content === 'string' ? msg.content : '';
      const raw = extractJsonPayload(content);
      if (!raw) {
        throw new OpenRouterApiError('invalid_model_output', 'OpenRouter returned an empty JSON payload.', true);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch (parseErr) {
        throw new OpenRouterApiError(
          'invalid_model_output',
          `OpenRouter returned malformed structured JSON: ${(parseErr as Error).message}`,
          true
        );
      }

      if (!isPlainObject(parsed)) {
        throw new OpenRouterApiError('invalid_model_output', 'OpenRouter returned non-object JSON payload.', true);
      }
      if (hasPrototypePollutionKey(parsed)) {
        throw new OpenRouterApiError(
          'invalid_model_output',
          'OpenRouter returned prohibited prototype-pollution key in structured JSON.',
          false
        );
      }

      if (Array.isArray(jsonSchema.required)) {
        for (const reqKey of jsonSchema.required) {
          if (typeof reqKey === 'string' && !(reqKey in parsed)) {
            throw new OpenRouterApiError(
              'invalid_model_output',
              `OpenRouter structured JSON missing required field '${reqKey}'.`,
              true
            );
          }
        }
      }

      return parsed as T;
    }
  );
}

export async function openrouterGenerateToolDecisionStep(params: {
  systemInstruction: string;
  contents: unknown[];
  functionDeclarations: FunctionDeclaration[];
  timeoutMs?: number;
  maxRetries?: number;
  simulateFailure?: SimulatedLlmFailure;
}): Promise<ToolDecisionStepResult> {
  const messages = convertGeminiContentsToOpenRouterMessages(params.systemInstruction, params.contents);
  const tools = convertFunctionDeclarationsToOpenRouterTools(params.functionDeclarations);

  return executeOpenRouterWithTimeoutAndRetry(
    params.timeoutMs ?? getOpenRouterCallTimeoutMs(),
    params.maxRetries ?? MAX_OPENROUTER_RETRIES,
    params.simulateFailure,
    async (signal, apiKey, model, baseUrl) => {
      const data = await callOpenRouterChatCompletions({
        baseUrl,
        apiKey,
        signal,
        body: {
          model,
          temperature: 0,
          messages,
          tools,
          tool_choice: 'auto',
        },
      });

      const msg = data.choices?.[0]?.message;
      if (!isPlainObject(msg)) {
        throw new OpenRouterApiError('invalid_model_output', 'OpenRouter response missing message object.', true);
      }

      const calls: ValidatedToolCall[] = validateOpenRouterToolCalls(
        msg.tool_calls,
        params.functionDeclarations
      );
      const text = typeof msg.content === 'string' ? msg.content.trim() : '';

      if (calls.length === 0 && !text) {
        throw new OpenRouterApiError(
          'invalid_model_output',
          'OpenRouter returned an empty response with zero tool calls and no text.',
          true
        );
      }

      const parts: unknown[] = [];
      if (text) {
        parts.push({ text });
      }
      for (const c of calls) {
        parts.push({
          functionCall: {
            ...(c.id ? { id: c.id } : {}),
            name: c.name,
            args: c.args,
          },
        });
      }

      return {
        functionCalls: calls,
        text,
        modelContent: {
          role: 'model',
          parts,
        },
      };
    }
  );
}

export async function openrouterCheckHealth(options?: {
  probeRemote?: boolean;
  timeoutMs?: number;
}): Promise<OpenRouterHealthDetails> {
  const baseUrl = getOpenRouterBaseUrl();
  const model = getOpenRouterModel();
  const isFree = isFreeOpenRouterModel(model);
  const configured = Boolean((process.env.OPENROUTER_API_KEY || '').trim());

  if (!isFree) {
    return {
      configured,
      baseUrl,
      model,
      isFreeModel: false,
      reachable: false,
      error: `Paid model '${model}' is disallowed by free-model policy. Set OPENROUTER_MODEL=openrouter/free.`,
    };
  }

  if (!configured) {
    return {
      configured: false,
      baseUrl,
      model,
      isFreeModel: true,
      reachable: false,
      error: 'OPENROUTER_API_KEY is not configured in server environment.',
    };
  }

  if (!options?.probeRemote) {
    return {
      configured: true,
      baseUrl,
      model,
      isFreeModel: true,
    };
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 3500;
  const timer = setTimeout(() => controller.abort(new Error('OpenRouter health probe timed out')), timeoutMs);
  try {
    const resp = await fetch(`${baseUrl}/auth/key`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY!.trim()}`,
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      return {
        configured: true,
        baseUrl,
        model,
        isFreeModel: true,
        reachable: false,
        error:
          resp.status === 401 || resp.status === 403
            ? 'OpenRouter API key rejected (401/403).'
            : `OpenRouter health probe returned HTTP ${resp.status}.`,
      };
    }
    return {
      configured: true,
      baseUrl,
      model,
      isFreeModel: true,
      reachable: true,
    };
  } catch (err) {
    const classified = classifyOpenRouterError(err, model);
    return {
      configured: true,
      baseUrl,
      model,
      isFreeModel: true,
      reachable: false,
      error: classified.message,
    };
  } finally {
    clearTimeout(timer);
  }
}
