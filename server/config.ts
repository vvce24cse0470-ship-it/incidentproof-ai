import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AiProviderName } from './agent/llmTypes.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(REPO_ROOT, 'data');
export const TICKETS_DIR = path.join(REPO_ROOT, 'support_tickets');
export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(REPO_ROOT, 'incidentproof.db');
export const PORT = Number(process.env.PORT || '3000');
export const TOOL_TIMEOUT_MS = Number(process.env.TOOL_TIMEOUT_MS || '8000');

export const COMPANIES = ['PlatformSRE', 'HackerRank', 'Claude', 'Visa'] as const;
export const KB_CORPUS_VERSION = 'incidentproof_v2';

export const ALLOWED_LAB_SERVICES = [
  'api-gateway',
  'payment-api',
  'auth-service',
  'payment-db',
  'stripe-adapter',
  'fraud-engine',
  'checkout-web',
  'worker-billing',
] as const;

export const ALLOWED_STATUSES = ['replied', 'escalated'] as const;
export const ALLOWED_REQUEST_TYPES = ['product_issue', 'feature_request', 'bug', 'invalid'] as const;
export const ALLOWED_SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;

export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';

function resolveGeminiModel(): string {
  const raw = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim().replace(/^models\//i, '');
  if (!raw || raw === 'gemini-2.5-flash' || raw === 'gemini-1.5-flash' || raw === 'gemini-1.5-pro') {
    return 'gemini-3.5-flash-lite';
  }
  return raw;
}

export function getAiProvider(): AiProviderName {
  const raw = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  if (!raw) return 'openrouter';
  if (raw === 'openrouter' || raw === 'gemini') return raw;
  throw new Error(
    `Invalid AI_PROVIDER '${process.env.AI_PROVIDER}': must be 'openrouter' (default) or 'gemini'.`
  );
}

export function getOpenRouterBaseUrl(): string {
  const raw = (process.env.OPENROUTER_BASE_URL || DEFAULT_OPENROUTER_BASE_URL).trim();
  return (raw || DEFAULT_OPENROUTER_BASE_URL).replace(/\/+$/, '');
}

export function getOpenRouterModel(): string {
  return (process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL).trim() || DEFAULT_OPENROUTER_MODEL;
}

export function isFreeOpenRouterModel(model: string): boolean {
  const clean = (model || '').trim().toLowerCase();
  if (!clean) return false;
  return clean === 'openrouter/free' || clean.endsWith(':free');
}

export function getGeminiModel(): string {
  return resolveGeminiModel();
}

export const GEMINI_MODEL = resolveGeminiModel();
export const OPENROUTER_BASE_URL = getOpenRouterBaseUrl();
export const OPENROUTER_MODEL = getOpenRouterModel();
export const DEFAULT_MANUAL_BASELINE_MINUTES = Number(process.env.MANUAL_BASELINE_MINUTES || '28');
export const APPROVAL_TTL_MINUTES = Number(process.env.APPROVAL_TTL_MINUTES || '30');
export const INVESTIGATION_TIME_BUDGET_MS = 95_000;
export const OPENROUTER_INVESTIGATION_TIME_BUDGET_MS = Number(
  process.env.OPENROUTER_INVESTIGATION_TIME_BUDGET_MS || '180000'
);
export const GEMINI_CALL_TIMEOUT_MS = 20_000;
export const OPENROUTER_CALL_TIMEOUT_MS = Number(process.env.OPENROUTER_TIMEOUT_MS || '45000');
export const MAX_INVESTIGATION_STEPS = 7;
export const MAX_TOOL_RETRIES = 1;
export const MAX_GEMINI_RETRIES = 1;
export const MAX_OPENROUTER_RETRIES = 1;
export const MAX_UNTRUSTED_INPUT_CHARS = 4000;

export function getOpenRouterCallTimeoutMs(): number {
  const val = Number(process.env.OPENROUTER_TIMEOUT_MS || String(OPENROUTER_CALL_TIMEOUT_MS));
  return Number.isFinite(val) && val >= 100 ? val : 45_000;
}

export function getInvestigationTimeBudgetMs(): number {
  if (getAiProvider() === 'openrouter') {
    const val = Number(
      process.env.OPENROUTER_INVESTIGATION_TIME_BUDGET_MS || String(OPENROUTER_INVESTIGATION_TIME_BUDGET_MS)
    );
    return Number.isFinite(val) && val >= 1000 ? val : 180_000;
  }
  return INVESTIGATION_TIME_BUDGET_MS;
}

export function isActiveProviderConfigured(): boolean {
  const provider = getAiProvider();
  if (provider === 'openrouter') {
    return Boolean(process.env.OPENROUTER_API_KEY?.trim()) && isFreeOpenRouterModel(getOpenRouterModel());
  }
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export interface SafeStartupConfigSummary {
  port: number;
  nodeEnv: string;
  dbPath: string;
  dbDirReady: boolean;
  aiProvider: AiProviderName;
  configuredModel: string;
  isLocalInference: boolean;
  openrouterConfigured: boolean;
  openrouterBaseUrl: string;
  openrouterModel: string;
  openrouterIsFree: boolean;
  openrouterTimeoutMs: number;
  geminiConfigured: boolean;
  geminiModel: string;
  envPasscodeConfigured: boolean;
  toolTimeoutMs: number;
  approvalTtlMinutes: number;
  manualBaselineMinutes: number;
}

export function validateStartupEnv(): SafeStartupConfigSummary {
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error(`Invalid PORT '${process.env.PORT}': must be an integer between 1 and 65535.`);
  }
  if (!Number.isFinite(TOOL_TIMEOUT_MS) || TOOL_TIMEOUT_MS < 100) {
    throw new Error(`Invalid TOOL_TIMEOUT_MS '${process.env.TOOL_TIMEOUT_MS}': must be >= 100 ms.`);
  }
  if (!Number.isFinite(APPROVAL_TTL_MINUTES) || APPROVAL_TTL_MINUTES < 1) {
    throw new Error(`Invalid APPROVAL_TTL_MINUTES '${process.env.APPROVAL_TTL_MINUTES}': must be >= 1 minute.`);
  }
  if (!Number.isFinite(DEFAULT_MANUAL_BASELINE_MINUTES) || DEFAULT_MANUAL_BASELINE_MINUTES < 1) {
    throw new Error(
      `Invalid MANUAL_BASELINE_MINUTES '${process.env.MANUAL_BASELINE_MINUTES}': must be >= 1 minute.`
    );
  }

  const aiProvider = getAiProvider();
  const openrouterBaseUrl = getOpenRouterBaseUrl();
  const openrouterModel = getOpenRouterModel();
  const openrouterTimeoutMs = getOpenRouterCallTimeoutMs();
  const openrouterIsFree = isFreeOpenRouterModel(openrouterModel);

  let parsedOpenRouterUrl: URL;
  try {
    parsedOpenRouterUrl = new URL(openrouterBaseUrl);
  } catch {
    throw new Error(`Invalid OPENROUTER_BASE_URL '${openrouterBaseUrl}': must be a valid HTTP/HTTPS URL.`);
  }
  if (parsedOpenRouterUrl.protocol !== 'http:' && parsedOpenRouterUrl.protocol !== 'https:') {
    throw new Error(
      `Invalid OPENROUTER_BASE_URL scheme '${parsedOpenRouterUrl.protocol}': must be http or https.`
    );
  }
  if (aiProvider === 'openrouter' && !openrouterModel) {
    throw new Error('OPENROUTER_MODEL must be a non-empty free model name when AI_PROVIDER=openrouter.');
  }
  if (aiProvider === 'openrouter' && !openrouterIsFree) {
    throw new Error(
      `Paid or non-free OpenRouter model '${openrouterModel}' is disallowed by policy. Use '${DEFAULT_OPENROUTER_MODEL}' or a ':free' model variant.`
    );
  }
  if (!Number.isFinite(openrouterTimeoutMs) || openrouterTimeoutMs < 100) {
    throw new Error(`Invalid OPENROUTER_TIMEOUT_MS '${process.env.OPENROUTER_TIMEOUT_MS}': must be >= 100 ms.`);
  }

  for (const key of Object.keys(process.env)) {
    if (key.startsWith('VITE_') && /(API_KEY|SECRET|PASSCODE|PASSWORD|TOKEN)/i.test(key) && process.env[key]?.trim()) {
      throw new Error(`Unsafe client environment variable '${key}' detected: server secrets must never use VITE_* prefix.`);
    }
  }

  const dbDir = path.dirname(DB_PATH);
  fs.mkdirSync(dbDir, { recursive: true });

  const geminiModel = getGeminiModel();
  return {
    port: PORT,
    nodeEnv: process.env.NODE_ENV || 'development',
    dbPath: DB_PATH,
    dbDirReady: fs.existsSync(dbDir),
    aiProvider,
    configuredModel: aiProvider === 'openrouter' ? openrouterModel : geminiModel,
    isLocalInference: false,
    openrouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    openrouterBaseUrl,
    openrouterModel,
    openrouterIsFree,
    openrouterTimeoutMs,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    geminiModel,
    envPasscodeConfigured: Boolean(process.env.REVIEWER_PASSCODE?.trim()),
    toolTimeoutMs: TOOL_TIMEOUT_MS,
    approvalTtlMinutes: APPROVAL_TTL_MINUTES,
    manualBaselineMinutes: DEFAULT_MANUAL_BASELINE_MINUTES,
  };
}

// Retrieval parameters preserved from original code/config.py
export const DEFAULT_TOP_K = 5;
export const DEFAULT_RERANK_CANDIDATES = 40;
export const RRF_K = 60;
export const HYBRID_VECTOR_WEIGHT = 0.7;
export const HYBRID_FTS_WEIGHT = 0.3;

// Deterministic chunking parameters preserved from code/ingest/chunker.py
export const CHUNK_TARGET_CHARS = 800 * 4;
export const CHUNK_OVERLAP_CHARS = 100 * 4;
export const MAX_TOOL_CALLS_PER_TICKET = 10;
export const CONFIDENCE_AUTO_THRESHOLD = 0.7;

export const HACKERRANK_ALIASES: Record<string, string> = {
  hackerrank_community: 'community',
  general_help: 'general_help',
  interview_settings: 'interviews',
  interviews: 'interviews',
  screen: 'screen',
  library: 'library',
  engage: 'engage',
  settings: 'settings',
  skillup: 'skillup',
  integrations: 'integrations',
  academy: 'academy',
  chakra: 'chakra',
  release_notes: 'release_notes',
  reports: 'reports',
  billing: 'billing',
  resume_builder: 'resume_builder',
  plagiarism_detection: 'plagiarism_detection',
  frequently_asked_questions: 'faq',
  faqs: 'faq',
  uncategorized: 'uncategorized',
};

export const CLAUDE_ALIASES: Record<string, string> = {
  privacy_and_legal: 'privacy',
  conversation_management: 'conversation_management',
  claude_code: 'claude_code',
  claude_for_education: 'claude_for_education',
  claude_for_government: 'claude_for_government',
  claude_for_nonprofits: 'claude_for_nonprofits',
  claude_api_and_console: 'claude_api',
  team_and_enterprise_plans: 'team_and_enterprise_plans',
  pro_and_max_plans: 'pro_and_max_plans',
  amazon_bedrock: 'amazon_bedrock',
  claude_desktop: 'claude_desktop',
  claude_in_chrome: 'claude_in_chrome',
  claude_mobile_apps: 'claude_mobile_apps',
  connectors: 'connectors',
  safeguards: 'safeguards',
  'identity_management_(sso,_jit,_scim)': 'identity_management',
  identity_management: 'identity_management',
  billing: 'billing',
  pricing_and_billing: 'billing',
  usage_and_limits: 'usage_and_limits',
  troubleshooting: 'troubleshooting',
};

export const VISA_PATH_MAP: Record<string, string> = {
  'support/consumer/travel-support': 'travel_support',
  'support/consumer': 'consumer',
  'support/merchant': 'merchant',
  'support/small-business': 'small_business',
  support: 'general_support',
};

export const KNOWN_LABELS = Array.from(
  new Set([
    ...Object.values(HACKERRANK_ALIASES),
    ...Object.values(CLAUDE_ALIASES),
    ...Object.values(VISA_PATH_MAP),
    'general',
  ])
).sort();
