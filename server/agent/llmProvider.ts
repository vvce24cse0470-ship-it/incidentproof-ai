import { FunctionDeclaration } from '@google/genai';
import { getAiProvider, getGeminiModel } from '../config.ts';
import {
  GeminiApiError,
  generateStructuredJson as geminiGenerateStructuredJson,
  generateToolDecisionStep as geminiGenerateToolDecisionStep,
  generateWebSearchGrounded as geminiGenerateWebSearchGrounded,
  Type,
} from './geminiClient.ts';
import {
  LlmApiError,
  ProviderStatusInfo,
  SimulatedLlmFailure,
  ToolDecisionStepResult,
  WebSearchGroundedResult,
} from './llmTypes.ts';
import {
  OpenRouterApiError,
  openrouterCheckHealth,
  openrouterGenerateStructuredJson,
  openrouterGenerateToolDecisionStep,
} from './openrouterClient.ts';

export { GeminiApiError, LlmApiError, OpenRouterApiError, Type };
export type { SimulatedLlmFailure, ProviderStatusInfo };

export async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  timeoutMs?: number;
  maxRetries?: number;
  simulateFailure?: SimulatedLlmFailure;
}): Promise<T> {
  const provider = getAiProvider();
  if (provider === 'gemini') {
    return geminiGenerateStructuredJson<T>(params);
  }
  return openrouterGenerateStructuredJson<T>(params);
}

export async function generateToolDecisionStep(params: {
  systemInstruction: string;
  contents: unknown[];
  functionDeclarations: FunctionDeclaration[];
  timeoutMs?: number;
  maxRetries?: number;
  simulateFailure?: SimulatedLlmFailure;
}): Promise<ToolDecisionStepResult> {
  const provider = getAiProvider();
  if (provider === 'gemini') {
    return geminiGenerateToolDecisionStep(params);
  }
  return openrouterGenerateToolDecisionStep(params);
}

export async function generateWebSearchGrounded(query: string): Promise<WebSearchGroundedResult> {
  const provider = getAiProvider();
  if (provider === 'openrouter') {
    throw new OpenRouterApiError(
      'provider_unavailable',
      'External grounded web search (web_search_public) is unavailable in OpenRouter mode. Use internal runbooks, KB, logs, and Incident Lab tools instead.',
      false
    );
  }
  return geminiGenerateWebSearchGrounded(query);
}

export async function getProviderStatus(options?: { probeRemote?: boolean }): Promise<ProviderStatusInfo> {
  const provider = getAiProvider();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const geminiModel = getGeminiModel();
  const openrouter = await openrouterCheckHealth({ probeRemote: options?.probeRemote });
  const checkedAt = new Date().toISOString();

  if (provider === 'gemini') {
    return {
      provider: 'gemini',
      model: geminiModel,
      available: geminiConfigured,
      isLocal: false,
      error: geminiConfigured
        ? undefined
        : 'GEMINI_API_KEY is not configured in server environment.',
      checkedAt,
      openrouter,
      geminiConfigured,
      geminiModel,
    };
  }

  return {
    provider: 'openrouter',
    model: openrouter.model,
    available: openrouter.configured && openrouter.isFreeModel && openrouter.reachable !== false,
    isLocal: false,
    error: openrouter.error,
    checkedAt,
    openrouter,
    geminiConfigured,
    geminiModel,
  };
}
