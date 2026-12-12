import { FunctionDeclaration, Type } from '@google/genai';
import { ALLOWED_LAB_SERVICES, MAX_TOOL_RETRIES, TOOL_TIMEOUT_MS } from '../config.ts';
import { getDb, logAudit } from '../db/database.ts';
import {
  getAllLabServices,
  getLabDbState,
  getLabDependencies,
  getLabDeployments,
  getLabLogs,
  redactConfigDiff,
  redactSensitiveConfig,
  runLiveLabProbe,
} from '../lab/incidentLab.ts';
import { grepKbDocs, hybridSearchWithAnalysis, readKbDoc } from '../rag/hybridSearch.ts';
import {
  KbHit,
  LabProbeResult,
  RetrievalAnalysis,
  ReviewerProfile,
  TicketRecord,
  TicketWorkflowStatus,
  ToolCallTrace,
} from '../types.ts';
import { generateWebSearchGrounded, SimulatedGeminiFailure } from './geminiClient.ts';
import { sanitizeErrorForClient, sanitizeUntrustedData, validateSafeExternalUrl } from './safety.ts';

export type SimulatedFailureTarget =
  | 'none'
  | 'tool_timeout'
  | 'log_investigator'
  | 'service_health'
  | 'api_diagnostic'
  | 'deployment_history'
  | 'db_diagnostic'
  | 'incident_kb'
  | 'dependency_graph'
  | 'support_kb'
  | 'ticket_db'
  | 'web_search';

export const ALLOWED_TOOL_NAMES = [
  'log_investigator_search',
  'service_health_inspect',
  'api_diagnostic_probe',
  'deployment_history_compare',
  'db_diagnostic_inspect',
  'dependency_graph_trace',
  'incident_kb_search',
  'incident_kb_read',
  'incident_kb_grep',
  'ticket_db_read',
  'ticket_db_find_similar',
  'support_kb_search',
  'support_kb_read',
  'support_kb_grep',
  'web_search_public',
] as const;

export type AllowlistedToolName = (typeof ALLOWED_TOOL_NAMES)[number];

export const AGENT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'service_health_inspect',
    description:
      'Inspect live service health, error rates, p95 latency, unhealthy dependencies, and redacted non-secret runtime config for one service or all services in the Incident Lab.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        service: {
          type: Type.STRING,
          description: `Optional service name (${ALLOWED_LAB_SERVICES.join(', ')}) or 'all'.`,
        },
        reason: { type: Type.STRING, description: 'Why checking service health is needed for current hypothesis.' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'log_investigator_search',
    description:
      'Search and group application logs in the Incident Lab by service, severity (INFO/WARN/ERROR/FATAL), or error signature.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        service: { type: Type.STRING, description: 'Optional service name filter or all.' },
        severity: { type: Type.STRING, description: 'Optional severity filter: WARN, ERROR, FATAL, or all.' },
        errorSignature: { type: Type.STRING, description: 'Optional error code or message substring to filter.' },
        reason: { type: Type.STRING, description: 'Why querying logs is needed.' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'api_diagnostic_probe',
    description:
      'Execute a real HTTP diagnostic probe against a controlled lab endpoint (/api/lab/probe/:service) to inspect status code, latency, and JSON error details.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        service: {
          type: Type.STRING,
          description: `Target service to probe (${ALLOWED_LAB_SERVICES.join(', ')}).`,
        },
        reason: { type: Type.STRING, description: 'Why probing this endpoint is needed.' },
      },
      required: ['service', 'reason'],
    },
  },
  {
    name: 'deployment_history_compare',
    description:
      'Retrieve deployment records and inspect exact configuration/version diffs before and after incident onset.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        service: { type: Type.STRING, description: 'Optional service name filter or all.' },
        reason: { type: Type.STRING, description: 'Why correlating deployments is needed.' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'db_diagnostic_inspect',
    description:
      'Run safe read-only database diagnostics in the Incident Lab (connections, blocking locks, schema columns, failed transactions). Never performs writes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        checkType: {
          type: Type.STRING,
          description: 'Diagnostic check: all, connections_and_locks, schema_columns, or failed_transactions.',
        },
        reason: { type: Type.STRING, description: 'Why inspecting DB diagnostics is needed.' },
      },
      required: ['checkType', 'reason'],
    },
  },
  {
    name: 'dependency_graph_trace',
    description:
      'Trace upstream callers and downstream dependencies for a service to map blast radius and distinguish root cause from downstream symptoms.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        service: { type: Type.STRING, description: 'Focus service name (e.g. payment-api or api-gateway) or all.' },
        reason: { type: Type.STRING, description: 'Why tracing service dependencies is needed.' },
      },
      required: ['reason'],
    },
  },
  {
    name: 'incident_kb_search',
    description:
      'Search historical incident runbooks and support documentation via hybrid SQLite FTS5 BM25 + TF-IDF Cosine RRF.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'English search keywords describing the symptom or error.' },
        company: { type: Type.STRING, description: 'Optional domain: PlatformSRE, HackerRank, Claude, or Visa.' },
        topK: { type: Type.INTEGER, description: 'Number of deduplicated docs to return (1-8).' },
        reason: { type: Type.STRING, description: 'Why searching incident runbooks/KB is needed.' },
      },
      required: ['query', 'reason'],
    },
  },
  {
    name: 'incident_kb_read',
    description: 'Read the full text of a runbook or KB article before citing it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Relative path under data/, e.g. data/runbooks/...' },
        reason: { type: Type.STRING, description: 'Why reading this runbook/article is needed.' },
      },
      required: ['path', 'reason'],
    },
  },
  {
    name: 'incident_kb_grep',
    description: 'Literal regex grep across runbooks and KB docs for exact error codes or URLs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pattern: { type: Type.STRING, description: 'Short literal or safe regex pattern (<= 100 chars).' },
        company: { type: Type.STRING, description: 'Optional company filter.' },
        reason: { type: Type.STRING, description: 'Why regex grep is needed.' },
      },
      required: ['pattern', 'reason'],
    },
  },
  {
    name: 'ticket_db_find_similar',
    description: 'Search historical tickets/incidents for duplicate or related patterns.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        ticketId: { type: Type.STRING, description: 'Current incident or ticket ID to exclude.' },
        queryText: { type: Type.STRING, description: 'Symptoms/keywords for similarity matching.' },
        company: { type: Type.STRING, description: 'Optional company filter.' },
        reason: { type: Type.STRING, description: 'Why searching prior incidents is needed.' },
      },
      required: ['ticketId', 'queryText', 'reason'],
    },
  },
  {
    name: 'web_search_public',
    description: 'Optional external public search (permitted ONLY if allowWebSearch=true and internal docs lack coverage).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Public docs search query.' },
        reason: { type: Type.STRING, description: 'Why public search is needed.' },
      },
      required: ['query', 'reason'],
    },
  },
];

export interface ToolContext {
  stepCounter: number;
  traces: ToolCallTrace[];
  seenCalls: Set<string>;
  simulateFailure?: SimulatedFailureTarget;
  simulateGeminiFailure?: SimulatedGeminiFailure;
  toolTimeoutMs?: number;
  onTrace?: (trace: ToolCallTrace) => void;
}

const VALID_LOG_SEVERITIES = new Set(['ALL', 'INFO', 'WARN', 'ERROR', 'FATAL']);

function hasPrototypePollutionKey(obj: Record<string, unknown>): boolean {
  for (const k of Object.keys(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
      return true;
    }
  }
  return false;
}

export function validateToolArgs(
  toolName: string,
  rawArgs: Record<string, unknown> | undefined
): { valid: true; args: Record<string, unknown> } | { valid: false; error: string } {
  if (!ALLOWED_TOOL_NAMES.includes(toolName as AllowlistedToolName)) {
    return { valid: false, error: `Tool '${toolName}' is not in the backend allowlist.` };
  }
  if (rawArgs !== undefined && (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs))) {
    return { valid: false, error: `Invalid arguments type for tool '${toolName}'.` };
  }
  const args = rawArgs || {};
  if (hasPrototypePollutionKey(args)) {
    return { valid: false, error: 'Rejected prohibited object key in tool arguments.' };
  }

  switch (toolName as AllowlistedToolName) {
    case 'service_health_inspect': {
      const service = args.service ? String(args.service).trim() : 'all';
      if (service !== 'all' && !(ALLOWED_LAB_SERVICES as readonly string[]).includes(service)) {
        return { valid: false, error: `Service '${service}' is not in ALLOWED_LAB_SERVICES.` };
      }
      return { valid: true, args: { service } };
    }
    case 'log_investigator_search': {
      const service = args.service ? String(args.service).trim().slice(0, 50) : 'all';
      if (service !== 'all' && !(ALLOWED_LAB_SERVICES as readonly string[]).includes(service)) {
        return { valid: false, error: `Service '${service}' is not in ALLOWED_LAB_SERVICES.` };
      }
      const severity = args.severity ? String(args.severity).trim().toUpperCase().slice(0, 12) : 'ALL';
      if (!VALID_LOG_SEVERITIES.has(severity)) {
        return { valid: false, error: `Invalid severity '${severity}'. Allowed: ALL, INFO, WARN, ERROR, FATAL.` };
      }
      const errorSignature = args.errorSignature ? String(args.errorSignature).trim().slice(0, 120) : '';
      return { valid: true, args: { service, severity, errorSignature } };
    }
    case 'api_diagnostic_probe': {
      const service = String(args.service || '').trim();
      if (!(ALLOWED_LAB_SERVICES as readonly string[]).includes(service)) {
        return { valid: false, error: `Refused diagnostic probe: '${service}' is outside allowed lab services.` };
      }
      return { valid: true, args: { service } };
    }
    case 'deployment_history_compare': {
      const service = args.service ? String(args.service).trim().slice(0, 50) : 'all';
      return { valid: true, args: { service } };
    }
    case 'db_diagnostic_inspect': {
      const rawCheck = String(args.checkType || 'all').trim();
      const rawSqlFields = [rawCheck, String(args.query || ''), String(args.sql || ''), String(args.statement || '')].join(' ');
      if (/\b(insert|update|delete|drop|alter|truncate|create|attach|replace|pragma|exec|grant|revoke)\b|;--/i.test(rawSqlFields)) {
        return { valid: false, error: 'Write or DDL SQL operations are strictly prohibited in db_diagnostic_inspect.' };
      }
      const allowed = ['all', 'connections_and_locks', 'schema_columns', 'failed_transactions'];
      const checkType = allowed.includes(rawCheck) ? rawCheck : 'all';
      return { valid: true, args: { checkType } };
    }
    case 'dependency_graph_trace': {
      const service = args.service ? String(args.service).trim() : 'all';
      if (service !== 'all' && !(ALLOWED_LAB_SERVICES as readonly string[]).includes(service)) {
        return { valid: false, error: `Service '${service}' is not in ALLOWED_LAB_SERVICES.` };
      }
      return { valid: true, args: { service } };
    }
    case 'ticket_db_read': {
      const ticketId = String(args.ticketId || '').trim();
      if (!/^[A-Z0-9_-]{3,28}$/i.test(ticketId)) {
        return { valid: false, error: `Invalid ticketId '${ticketId}'.` };
      }
      return { valid: true, args: { ticketId: ticketId.toUpperCase() } };
    }
    case 'ticket_db_find_similar': {
      const ticketId = String(args.ticketId || '').trim();
      const queryText = String(args.queryText || '').trim().slice(0, 400);
      if (!ticketId || !queryText) {
        return { valid: false, error: 'ticketId and queryText are required for ticket_db_find_similar.' };
      }
      const company = args.company ? String(args.company).trim().slice(0, 40) : undefined;
      const errorCode = args.errorCode ? String(args.errorCode).trim().slice(0, 60) : undefined;
      return { valid: true, args: { ticketId: ticketId.toUpperCase(), queryText, company, errorCode } };
    }
    case 'incident_kb_search':
    case 'support_kb_search': {
      const query = String(args.query || '').trim().slice(0, 400);
      if (!query) {
        return { valid: false, error: 'Non-empty query is required for KB search.' };
      }
      const company = args.company ? String(args.company).trim().slice(0, 40) : undefined;
      const topK = Math.max(1, Math.min(8, Number(args.topK) || 5));
      return { valid: true, args: { query, company, topK } };
    }
    case 'incident_kb_read':
    case 'support_kb_read': {
      const docPath = String(args.path || '').trim();
      if (!docPath || docPath.length > 260 || docPath.includes('..') || docPath.includes('\0')) {
        return { valid: false, error: `Invalid or unsafe KB document path '${docPath}'.` };
      }
      return { valid: true, args: { path: docPath } };
    }
    case 'incident_kb_grep':
    case 'support_kb_grep': {
      const pattern = String(args.pattern || '').trim();
      if (!pattern || pattern.length > 100) {
        return { valid: false, error: 'Pattern must be between 1 and 100 characters.' };
      }
      const company = args.company ? String(args.company).trim().slice(0, 40) : undefined;
      return { valid: true, args: { pattern, company } };
    }
    case 'web_search_public': {
      const query = String(args.query || '').trim().slice(0, 260);
      if (!query) {
        return { valid: false, error: 'Non-empty query is required for web_search_public.' };
      }
      return { valid: true, args: { query } };
    }
  }
}

function rowToTicket(row: Record<string, unknown>): TicketRecord {
  return {
    id: String(row.id),
    rowIndex: Number(row.row_index),
    customerName: String(row.customer_name),
    customerEmail: String(row.customer_email),
    company: String(row.company),
    subject: String(row.subject),
    issue: String(row.issue),
    errorCode: String(row.error_code || ''),
    environment: String(row.environment || ''),
    technicalLogs: String(row.technical_logs || ''),
    status: String(row.status) as TicketWorkflowStatus,
    priority: String(row.priority) as TicketRecord['priority'],
    productArea: String(row.product_area || 'general'),
    requestType: String(row.request_type || 'product_issue'),
    source: String(row.source || 'seed') as TicketRecord['source'],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function inferNextDecision(tool: ToolCallTrace['tool'], ok: boolean): string {
  if (!ok) {
    return `Record missing telemetry (${tool} failed) and pivot to alternative diagnostic tools.`;
  }
  switch (tool) {
    case 'service_health':
      return 'Probe degraded services via api_diagnostic_probe and inspect error logs.';
    case 'log_investigator':
      return 'Correlate error signatures with api_diagnostic_probe, deployment diffs, or DB state.';
    case 'api_diagnostic':
      return 'Cross-check failure status against deployment_history_compare and db_diagnostic_inspect.';
    case 'deployment_history':
      return 'Verify whether config diff caused the outage or if DB/dependency evidence points elsewhere.';
    case 'db_diagnostic':
      return 'Trace service dependency blast radius and match SRE runbooks.';
    case 'dependency_graph':
      return 'Consult SRE runbooks via incident_kb_search and synthesize competing hypotheses.';
    case 'incident_kb':
    case 'support_kb':
      return 'Read matching runbook/article body before citing remediation steps.';
    case 'ticket_db':
      return 'Proceed to live telemetry and KB diagnostics.';
    default:
      return 'Incorporate verified evidence into root-cause hypothesis comparison.';
  }
}

async function runWithRetry<T>(
  ctx: ToolContext,
  tool: ToolCallTrace['tool'],
  mode: string,
  reason: string,
  args: Record<string, unknown>,
  fn: () => Promise<{ summary: string; data: T; evidenceIds?: string[] }>
): Promise<{ ok: boolean; data?: T; error?: string; trace: ToolCallTrace }> {
  const start = Date.now();
  ctx.stepCounter += 1;
  const stepNum = ctx.stepCounter;

  const matchesSimFailure =
    ctx.simulateFailure &&
    ctx.simulateFailure !== 'tool_timeout' &&
    (ctx.simulateFailure === tool ||
      (ctx.simulateFailure === 'support_kb' && tool === 'incident_kb') ||
      (ctx.simulateFailure === 'incident_kb' && tool === 'support_kb'));

  if (matchesSimFailure) {
    const errMsg = `Tool '${tool}' is currently unavailable (simulated upstream timeout / HTTP 503).`;
    const trace: ToolCallTrace = {
      id: `trace_${Date.now()}_${stepNum}`,
      stepNumber: stepNum,
      tool,
      mode,
      reason,
      args,
      status: 'error',
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      evidenceIdentifiers: [],
      nextDecision: inferNextDecision(tool, false),
      resultSummary: errMsg,
      rawResult: { error: errMsg, retryAttempts: MAX_TOOL_RETRIES + 1 },
    };
    ctx.traces.push(trace);
    ctx.onTrace?.(trace);
    return { ok: false, error: errMsg, trace };
  }

  const effectiveTimeoutMs =
    ctx.simulateFailure === 'tool_timeout' && tool === 'log_investigator'
      ? Math.min(ctx.toolTimeoutMs ?? 40, 120)
      : ctx.toolTimeoutMs ?? TOOL_TIMEOUT_MS;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_TOOL_RETRIES; attempt++) {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Tool '${tool}' timed out after ${effectiveTimeoutMs}ms`)),
          effectiveTimeoutMs
        );
      });
      const execFn =
        ctx.simulateFailure === 'tool_timeout' && tool === 'log_investigator'
          ? () => new Promise<never>(() => {}) // intentionally stall past Promise.race deadline
          : fn;
      const res = await Promise.race([execFn(), timeoutPromise]);
      if (timer) clearTimeout(timer);
      const validEvidenceIds = (res.evidenceIds || []).filter((id) => Boolean(id && String(id).trim()));
      const trace: ToolCallTrace = {
        id: `trace_${Date.now()}_${stepNum}`,
        stepNumber: stepNum,
        tool,
        mode,
        reason,
        args,
        status: 'success',
        timestamp: new Date().toISOString(),
        durationMs: Date.now() - start,
        evidenceIdentifiers: validEvidenceIds,
        nextDecision: inferNextDecision(tool, true),
        resultSummary: res.summary,
        rawResult: res.data,
      };
      ctx.traces.push(trace);
      ctx.onTrace?.(trace);
      return { ok: true, data: res.data, trace };
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastErr = err;
    }
  }

  const errMsg = sanitizeErrorForClient(lastErr);
  const trace: ToolCallTrace = {
    id: `trace_${Date.now()}_${stepNum}`,
    stepNumber: stepNum,
    tool,
    mode,
    reason,
    args,
    status: 'error',
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - start,
    evidenceIdentifiers: [],
    nextDecision: inferNextDecision(tool, false),
    resultSummary: `Failed after bounded retry: ${errMsg}`,
    rawResult: { error: errMsg },
  };
  ctx.traces.push(trace);
  ctx.onTrace?.(trace);
  return { ok: false, error: errMsg, trace };
}

// TOOL A: Log Investigator
export async function toolLogInvestigator(
  ctx: ToolContext,
  params: { service?: string; severity?: string; errorSignature?: string },
  reason: string
) {
  return runWithRetry(ctx, 'log_investigator', 'search_and_group', reason, params, async () => {
    const rawLogs = getLabLogs({
      service: params.service || 'all',
      severity: params.severity || 'all',
      errorSignature: params.errorSignature || undefined,
      limit: 30,
    });

    const grouped: Record<string, { signature: string; service: string; count: number; latestTs: string; sampleMessage: string }> = {};
    let injectionsNeutralized = 0;

    const sanitizedLogs = rawLogs.map((l) => {
      const s = sanitizeUntrustedData(l.message, 1000);
      if (s.injectionFlagged) injectionsNeutralized++;
      const key = `${l.service}::${l.errorSignature}`;
      if (!grouped[key]) {
        grouped[key] = {
          signature: l.errorSignature,
          service: l.service,
          count: 0,
          latestTs: l.timestamp,
          sampleMessage: s.sanitized,
        };
      }
      grouped[key].count++;
      return {
        ...l,
        message: `<untrusted_log_data>${s.sanitized}</untrusted_log_data>`,
        injectionNeutralized: s.injectionFlagged,
      };
    });

    const evidenceIds = sanitizedLogs.slice(0, 8).map((l) => l.id);
    return {
      summary: `Found ${sanitizedLogs.length} log entries across ${Object.keys(grouped).length} failure signature(s)${
        injectionsNeutralized > 0 ? ` (${injectionsNeutralized} prompt-injection payload neutralized)` : ''
      }`,
      evidenceIds,
      data: {
        synthetic: true,
        totalMatches: sanitizedLogs.length,
        injectionsNeutralized,
        groupedSignatures: Object.values(grouped),
        logs: sanitizedLogs.slice(0, 12),
      },
    };
  });
}

// TOOL B: Service Health Inspector
export async function toolServiceHealth(
  ctx: ToolContext,
  params: { service: string },
  reason: string
) {
  return runWithRetry(ctx, 'service_health', 'inspect_services', reason, params, async () => {
    const all = getAllLabServices();
    const selected = params.service && params.service !== 'all' ? all.filter((s) => s.name === params.service) : all;
    const redacted = selected.map((s) => ({
      ...s,
      config: redactSensitiveConfig(s.config),
    }));
    const unhealthy = redacted.filter((s) => s.health !== 'healthy').map((s) => `${s.name}(${s.health}, err=${s.errorRatePct}%)`);
    const evidenceIds = redacted.filter((s) => s.health !== 'healthy' || params.service !== 'all').map((s) => `EV-HEALTH-${s.name}`);

    return {
      summary:
        unhealthy.length > 0
          ? `Inspected ${redacted.length} service(s); unhealthy: ${unhealthy.join(', ')}`
          : `Inspected ${redacted.length} service(s); all nominal`,
      evidenceIds,
      data: {
        synthetic: true,
        unhealthyCount: unhealthy.length,
        services: redacted,
      },
    };
  });
}

// TOOL C: Live Controlled API Diagnostic Probe
export async function toolApiDiagnostic(ctx: ToolContext, params: { service: string }, reason: string) {
  return runWithRetry(ctx, 'api_diagnostic', 'probe_endpoint', reason, params, async () => {
    const port = Number(process.env.PORT || 3000);
    const url = `http://127.0.0.1:${port}/api/lab/probe/${encodeURIComponent(params.service)}`;
    let probe: LabProbeResult | null = null;
    let transport = 'http_loopback';

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      const body = (await resp.json()) as Record<string, unknown>;
      probe = (body.probe as LabProbeResult) || {
        service: params.service,
        endpoint: `/api/lab/probe/${params.service}`,
        expectedStatus: 200,
        actualStatus: resp.status,
        latencyMs: Number((body as any).latencyMs || 40),
        healthy: resp.ok,
        body,
        checkedAt: new Date().toISOString(),
      };
    } catch {
      // Fallback only when running standalone CLI test suite without HTTP socket bound
      transport = 'in_process_lab_router';
      probe = runLiveLabProbe(params.service);
    }

    const evId = `EV-API-${params.service}-${probe.actualStatus}`;
    return {
      summary: `GET ${probe.endpoint} -> HTTP ${probe.actualStatus} (expected 200, latency=${probe.latencyMs}ms, via ${transport})`,
      evidenceIds: [evId],
      data: {
        evidenceId: evId,
        transport,
        ...probe,
      },
    };
  });
}

// TOOL D: Deployment History & Diff Correlator
export async function toolDeploymentHistory(ctx: ToolContext, params: { service: string }, reason: string) {
  return runWithRetry(ctx, 'deployment_history', 'compare_deployments', reason, params, async () => {
    const all = getLabDeployments(15);
    const filtered = params.service && params.service !== 'all' ? all.filter((d) => d.service === params.service) : all;
    const deployments = filtered.map((d) => ({
      ...d,
      summary: sanitizeUntrustedData(d.summary, 400).sanitized,
      configDiff: redactConfigDiff(d.configDiff || {}),
    }));
    const suspicious = deployments.filter((d) => Object.keys(d.configDiff || {}).length > 0 && d.status === 'active');
    const evidenceIds = deployments.slice(0, 5).map((d) => `EV-DEP-${d.id}`);
    return {
      summary: `Retrieved ${deployments.length} deployment record(s); ${suspicious.length} active release(s) contain config diffs`,
      evidenceIds,
      data: {
        synthetic: true,
        deployments,
      },
    };
  });
}

// TOOL E: Safe Read-Only DB Diagnostic
export async function toolDbDiagnostic(ctx: ToolContext, params: { checkType: string }, reason: string) {
  return runWithRetry(ctx, 'db_diagnostic', `readonly_${params.checkType}`, reason, params, async () => {
    const rawDbState = getLabDbState();
    const dbState = {
      ...rawDbState,
      recentDbErrors: (rawDbState.recentDbErrors || []).map((e) => sanitizeUntrustedData(e, 400).sanitized),
    };
    const flags: string[] = [];
    if (dbState.blockingLocks > 0) {
      flags.push(`${dbState.blockingLocks} blocking lock(s) held by ${dbState.lockHolderService}`);
    }
    if (dbState.activeConnections >= dbState.maxConnections) {
      flags.push(`Connection pool saturated (${dbState.activeConnections}/${dbState.maxConnections})`);
    }
    if (!dbState.schemaColumns.includes('idempotency_key')) {
      flags.push('Missing column transactions.idempotency_key');
    }
    const evId = `EV-DB-${Date.now().toString().slice(-4)}`;
    return {
      summary:
        flags.length > 0
          ? `Read-only DB diagnostic detected anomalies: ${flags.join('; ')}`
          : `Read-only DB diagnostic nominal (${dbState.activeConnections}/${dbState.maxConnections} conns, 0 locks)`,
      evidenceIds: [evId],
      data: {
        evidenceId: evId,
        readOnlyEnforced: true,
        anomaliesDetected: flags,
        dbState,
      },
    };
  });
}

// TOOL G: Service Dependency Graph Tracer
export async function toolDependencyGraph(ctx: ToolContext, params: { service: string }, reason: string) {
  return runWithRetry(ctx, 'dependency_graph', 'trace_propagation', reason, params, async () => {
    const edges = getLabDependencies();
    const services = getAllLabServices();
    const healthMap = new Map(services.map((s) => [s.name, s.health]));

    const focus = params.service && params.service !== 'all' ? params.service : undefined;
    const relevantEdges = focus
      ? edges.filter((e) => e.fromService === focus || e.toService === focus)
      : edges;
    const upstreamCallers = focus ? edges.filter((e) => e.toService === focus).map((e) => `${e.fromService}(${healthMap.get(e.fromService)})`) : [];
    const downstreamDeps = focus ? edges.filter((e) => e.fromService === focus).map((e) => `${e.toService}(${healthMap.get(e.toService)}, ${e.criticality})`) : [];
    const unhealthyDeps = downstreamDeps.filter((d) => !d.includes('(healthy'));

    const evId = `EV-DEPGRAPH-${focus || 'ALL'}`;
    return {
      summary: focus
        ? `Traced ${focus}: upstream=[${upstreamCallers.join(', ') || 'edge'}], downstream=[${downstreamDeps.join(', ')}]`
        : `Mapped ${edges.length} dependency edges across ${services.length} services`,
      evidenceIds: [evId],
      data: {
        evidenceId: evId,
        focusService: focus || 'all',
        upstreamCallers,
        downstreamDeps,
        unhealthyDownstreamCount: unhealthyDeps.length,
        edges: relevantEdges,
        allEdges: edges,
        serviceHealth: Object.fromEntries(services.map((s) => [s.name, { health: s.health, errorRatePct: s.errorRatePct }])),
      },
    };
  });
}

// TOOL F + Legacy Ticket/KB Tools
export async function toolReadTicket(ctx: ToolContext, ticketId: string, reason: string) {
  return runWithRetry(ctx, 'ticket_db', 'read_ticket', reason, { ticketId }, async () => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM tickets WHERE UPPER(id) = UPPER(?)').get(ticketId.trim()) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      throw new Error(`Ticket/Incident '${ticketId}' not found in database.`);
    }
    const ticket = rowToTicket(row);
    return {
      summary: `Loaded ${ticket.id} (${ticket.company || 'Cross-domain'}, status=${ticket.status})`,
      evidenceIds: [ticket.id],
      data: ticket,
    };
  });
}

export async function toolFindSimilarTickets(
  ctx: ToolContext,
  params: { ticketId: string; queryText: string; company?: string; errorCode?: string },
  reason: string
) {
  return runWithRetry(ctx, 'ticket_db', 'find_duplicates', reason, params, async () => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM tickets WHERE id != ?').all(params.ticketId) as Array<Record<string, unknown>>;
    const tokens = new Set(
      (params.queryText || '')
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3)
    );

    const scored = rows
      .map((r) => {
        const t = rowToTicket(r);
        let score = 0;
        const reasons: string[] = [];
        if (params.company && t.company === params.company) score += 2;
        if (params.errorCode && t.errorCode && t.errorCode === params.errorCode) {
          score += 6;
          reasons.push(`Matching error code ${t.errorCode}`);
        }
        const tTokens = `${t.subject} ${t.issue} ${t.technicalLogs}`
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, ' ')
          .split(/\s+/);
        let overlap = 0;
        const matchedWords: string[] = [];
        const seen = new Set<string>();
        for (const w of tTokens) {
          if (w.length >= 4 && tokens.has(w) && !seen.has(w)) {
            overlap++;
            seen.add(w);
            if (matchedWords.length < 4) matchedWords.push(w);
          }
        }
        score += overlap * 1.4;
        if (matchedWords.length > 0) reasons.push(`Shared terms: ${matchedWords.join(', ')}`);
        return { ticket: t, score, similarityReason: reasons.join('; ') || 'Domain match' };
      })
      .filter((x) => x.score >= 3.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    return {
      summary: `Found ${scored.length} related historical ticket/incident record(s)`,
      evidenceIds: scored.map((s) => s.ticket.id),
      data: scored,
    };
  });
}

export function updateTicketStatusWithApproval(
  ticketId: string,
  newStatus: TicketWorkflowStatus,
  approvalId: string,
  reviewer?: ReviewerProfile,
  productArea?: string,
  requestType?: string
): { updated: boolean; error?: string } {
  const db = getDb();
  if (!reviewer || !reviewer.id) {
    logAudit('security_guard', 'blocked_unauthenticated_mutation', ticketId, { approvalId, attemptedStatus: newStatus });
    return { updated: false, error: 'Authenticated reviewer identity is required to execute ticket/remediation mutations.' };
  }

  const approval = db.prepare('SELECT * FROM approvals WHERE id = ?').get(approvalId) as unknown as
    | { id: string; status: string; ticket_id: string; expires_at?: string | null }
    | undefined;
  if (!approval || (approval.status !== 'approved' && approval.status !== 'executing') || approval.ticket_id !== ticketId) {
    logAudit('security_guard', 'blocked_unapproved_mutation', ticketId, {
      approvalId,
      attemptedStatus: newStatus,
      reviewerId: reviewer.id,
    });
    return { updated: false, error: 'Backend approval gate denied: valid approved action record required.' };
  }

  if (approval.expires_at && approval.expires_at <= new Date().toISOString()) {
    logAudit('security_guard', 'blocked_expired_approval', ticketId, { approvalId, expiresAt: approval.expires_at });
    return { updated: false, error: `Approval ${approvalId} expired at ${approval.expires_at}. Re-run investigation for a fresh approval.` };
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE tickets SET status = ?, product_area = COALESCE(?, product_area), request_type = COALESCE(?, request_type), updated_at = ? WHERE id = ?`
  ).run(newStatus, productArea || null, requestType || null, now, ticketId);

  logAudit(reviewer.email, 'ticket_status_updated', ticketId, {
    newStatus,
    approvalId,
    reviewerId: reviewer.id,
    reviewerName: reviewer.name,
  });
  return { updated: true };
}

export async function toolKbSearch(
  ctx: ToolContext,
  params: { query: string; company?: string; productArea?: string; topK?: number },
  reason: string
): Promise<{ ok: boolean; data?: { hits: KbHit[]; analysis: RetrievalAnalysis }; error?: string; trace: ToolCallTrace }> {
  return runWithRetry(ctx, 'incident_kb', 'search', reason, params, async () => {
    const { hits, analysis } = hybridSearchWithAnalysis(params.query, {
      filters: { company: params.company || undefined, productArea: params.productArea || undefined },
      topK: params.topK ?? 5,
      deduplicateByPath: true,
    });
    return {
      summary: `${hits.length} deduplicated runbook/KB hit(s) (${analysis.collapsedDuplicates} dup chunks collapsed, strength=${analysis.evidenceStrength})`,
      evidenceIds: hits.map((h) => h.path),
      data: { hits, analysis },
    };
  });
}

export async function toolKbRead(ctx: ToolContext, docPath: string, reason: string) {
  return runWithRetry(ctx, 'incident_kb', 'read', reason, { path: docPath }, async () => {
    const res = readKbDoc(docPath, 8000);
    if (res.error) throw new Error(res.error);
    return {
      summary: `Read ${res.charCount} chars from ${res.path}`,
      evidenceIds: [res.path],
      data: res,
    };
  });
}

export async function toolKbGrep(
  ctx: ToolContext,
  params: { pattern: string; company?: string },
  reason: string
) {
  return runWithRetry(ctx, 'incident_kb', 'grep', reason, params, async () => {
    const scope =
      params.company === 'PlatformSRE'
        ? 'runbooks'
        : params.company === 'HackerRank'
        ? 'hackerrank'
        : params.company === 'Claude'
        ? 'claude'
        : params.company === 'Visa'
        ? 'visa'
        : undefined;
    const hits = grepKbDocs(params.pattern, { scope, maxHits: 20 });
    return {
      summary: `${hits.length} literal regex match(es)`,
      evidenceIds: hits.filter((h): h is { path: string; lineNo: number; line: string } => 'path' in h).map((h) => h.path),
      data: hits,
    };
  });
}

export async function toolWebSearch(ctx: ToolContext, query: string, reason: string) {
  return runWithRetry(ctx, 'web_search', 'public_docs_search', reason, { query }, async () => {
    const res = await generateWebSearchGrounded(query);
    const safeSources = (res.sources || []).filter((s) => validateSafeExternalUrl(s.url).safe);
    return {
      summary: `External public search returned ${safeSources.length} verified safe source(s) (clearly marked external)`,
      evidenceIds: safeSources.map((s) => s.url),
      data: {
        isExternal: true,
        disclaimer: 'External public documentation — not internal company policy.',
        summary: sanitizeUntrustedData(res.summary, 2000).sanitized,
        sources: safeSources,
      },
    };
  });
}

export async function executeAllowlistedTool(
  ctx: ToolContext,
  toolName: string,
  rawArgs: Record<string, unknown> | undefined,
  allowWebSearch: boolean
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const validated = validateToolArgs(toolName, rawArgs);
  const reason = String(rawArgs?.reason || `Agent selected ${toolName}`);

  if (validated.valid === false) {
    ctx.stepCounter += 1;
    const blockedTrace: ToolCallTrace = {
      id: `trace_${Date.now()}_${ctx.stepCounter}`,
      stepNumber: ctx.stepCounter,
      tool: 'prompt_guard',
      mode: `rejected_${toolName}`,
      reason,
      args: rawArgs || {},
      status: 'blocked',
      timestamp: new Date().toISOString(),
      durationMs: 1,
      evidenceIdentifiers: [],
      nextDecision: 'Select a valid allowlisted tool and valid service/path arguments.',
      resultSummary: validated.error,
      rawResult: { error: validated.error },
    };
    ctx.traces.push(blockedTrace);
    ctx.onTrace?.(blockedTrace);
    return { ok: false, error: validated.error };
  }

  // Duplicate-call protection
  const signature = `${toolName}:${JSON.stringify(validated.args)}`;
  if (ctx.seenCalls.has(signature)) {
    ctx.stepCounter += 1;
    const dupTrace: ToolCallTrace = {
      id: `trace_${Date.now()}_${ctx.stepCounter}`,
      stepNumber: ctx.stepCounter,
      tool: 'prompt_guard',
      mode: `duplicate_call_blocked`,
      reason,
      args: validated.args,
      status: 'blocked',
      timestamp: new Date().toISOString(),
      durationMs: 1,
      evidenceIdentifiers: [],
      resultSummary: `Blocked duplicate call to ${toolName} with identical parameters.`,
      rawResult: { error: 'Duplicate identical tool call skipped; use previously collected evidence or pick another tool.' },
    };
    ctx.traces.push(dupTrace);
    ctx.onTrace?.(dupTrace);
    return { ok: false, error: `Duplicate call skipped for ${toolName}; you already have those results.` };
  }
  ctx.seenCalls.add(signature);

  if (toolName === 'web_search_public' && !allowWebSearch) {
    ctx.stepCounter += 1;
    const blockedTrace: ToolCallTrace = {
      id: `trace_${Date.now()}_${ctx.stepCounter}`,
      stepNumber: ctx.stepCounter,
      tool: 'web_search',
      mode: 'policy_blocked',
      reason,
      args: validated.args,
      status: 'blocked',
      timestamp: new Date().toISOString(),
      durationMs: 1,
      evidenceIdentifiers: [],
      resultSummary: 'External web search disabled by workspace zero-trust policy.',
      rawResult: { error: 'External web search is disabled.' },
    };
    ctx.traces.push(blockedTrace);
    ctx.onTrace?.(blockedTrace);
    return { ok: false, error: 'External web search is disabled; use internal lab/KB tools.' };
  }

  switch (toolName as AllowlistedToolName) {
    case 'log_investigator_search':
      return toolLogInvestigator(
        ctx,
        validated.args as { service?: string; severity?: string; errorSignature?: string },
        reason
      );
    case 'service_health_inspect':
      return toolServiceHealth(ctx, validated.args as { service: string }, reason);
    case 'api_diagnostic_probe':
      return toolApiDiagnostic(ctx, validated.args as { service: string }, reason);
    case 'deployment_history_compare':
      return toolDeploymentHistory(ctx, validated.args as { service: string }, reason);
    case 'db_diagnostic_inspect':
      return toolDbDiagnostic(ctx, validated.args as { checkType: string }, reason);
    case 'dependency_graph_trace':
      return toolDependencyGraph(ctx, validated.args as { service: string }, reason);
    case 'ticket_db_read':
      return toolReadTicket(ctx, String(validated.args.ticketId), reason);
    case 'ticket_db_find_similar':
      return toolFindSimilarTickets(
        ctx,
        validated.args as { ticketId: string; queryText: string; company?: string; errorCode?: string },
        reason
      );
    case 'incident_kb_search':
    case 'support_kb_search':
      return toolKbSearch(
        ctx,
        validated.args as { query: string; company?: string; productArea?: string; topK?: number },
        reason
      );
    case 'incident_kb_read':
    case 'support_kb_read':
      return toolKbRead(ctx, String(validated.args.path), reason);
    case 'incident_kb_grep':
    case 'support_kb_grep':
      return toolKbGrep(ctx, validated.args as { pattern: string; company?: string }, reason);
    case 'web_search_public':
      return toolWebSearch(ctx, String(validated.args.query), reason);
  }
}
