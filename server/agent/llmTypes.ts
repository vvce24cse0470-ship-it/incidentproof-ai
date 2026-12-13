export type AiProviderName = 'openrouter' | 'gemini';

export type LlmErrorCategory =
  | 'provider_unavailable'
  | 'quota_exhausted'
  | 'auth_error'
  | 'model_error'
  | 'invalid_model_output'
  | 'invalid_tool_call'
  | 'timeout'
  | 'network_error'
  | 'unknown';

export type SimulatedLlmFailure =
  | 'none'
  | 'provider_unavailable'
  | 'quota_exhausted'
  | 'timeout'
  | 'auth_error'
  | 'invalid_model_output'
  | 'malformed_tool_call'
  | 'empty_response';

export class LlmApiError extends Error {
  category: LlmErrorCategory;
  retryable: boolean;
  provider: AiProviderName;

  constructor(
    provider: AiProviderName,
    category: LlmErrorCategory,
    message: string,
    retryable = false
  ) {
    super(message);
    this.name = 'LlmApiError';
    this.provider = provider;
    this.category = category;
    this.retryable = retryable;
  }
}

export interface ValidatedToolCall {
  name: string;
  args: Record<string, unknown>;
  id?: string;
}

export interface ToolDecisionStepResult {
  functionCalls: ValidatedToolCall[];
  text: string;
  modelContent: unknown;
}

export interface WebSearchGroundedResult {
  summary: string;
  sources: Array<{ title: string; url: string }>;
}

export interface OpenRouterHealthDetails {
  configured: boolean;
  baseUrl: string;
  model: string;
  isFreeModel: boolean;
  reachable?: boolean;
  error?: string;
}

export interface ProviderStatusInfo {
  provider: AiProviderName;
  model: string;
  available: boolean;
  isLocal: boolean;
  error?: string;
  checkedAt: string;
  openrouter: OpenRouterHealthDetails;
  geminiConfigured: boolean;
  geminiModel: string;
}
