import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(REPO_ROOT, 'data');
export const TICKETS_DIR = path.join(REPO_ROOT, 'support_tickets');
export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(REPO_ROOT, 'incidentproof.db');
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

function resolveGeminiModel(): string {
  const raw = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim().replace(/^models\//i, '');
  if (!raw || raw === 'gemini-2.5-flash' || raw === 'gemini-1.5-flash' || raw === 'gemini-1.5-pro') {
    return 'gemini-3.5-flash-lite';
  }
  return raw;
}

export const GEMINI_MODEL = resolveGeminiModel();
export const DEFAULT_MANUAL_BASELINE_MINUTES = Number(process.env.MANUAL_BASELINE_MINUTES || '28');
export const APPROVAL_TTL_MINUTES = Number(process.env.APPROVAL_TTL_MINUTES || '30');
export const INVESTIGATION_TIME_BUDGET_MS = 95_000;
export const GEMINI_CALL_TIMEOUT_MS = 20_000;
export const MAX_INVESTIGATION_STEPS = 7;
export const MAX_TOOL_RETRIES = 1;
export const MAX_GEMINI_RETRIES = 1;
export const MAX_UNTRUSTED_INPUT_CHARS = 4000;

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
