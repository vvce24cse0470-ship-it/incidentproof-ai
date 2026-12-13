import { FunctionDeclaration, Type } from '@google/genai';
import { ALLOWED_LAB_SERVICES } from '../config.ts';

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

const VALID_LOG_SEVERITIES = new Set(['ALL', 'INFO', 'WARN', 'ERROR', 'FATAL']);

const ALLOWED_PARAM_KEYS: Record<AllowlistedToolName, ReadonlySet<string>> = {
  service_health_inspect: new Set(['service', 'reason']),
  log_investigator_search: new Set(['service', 'severity', 'errorSignature', 'reason']),
  api_diagnostic_probe: new Set(['service', 'reason']),
  deployment_history_compare: new Set(['service', 'reason']),
  db_diagnostic_inspect: new Set(['checkType', 'reason', 'query', 'sql', 'statement']),
  dependency_graph_trace: new Set(['service', 'reason']),
  incident_kb_search: new Set(['query', 'company', 'topK', 'reason']),
  incident_kb_read: new Set(['path', 'reason']),
  incident_kb_grep: new Set(['pattern', 'company', 'reason']),
  ticket_db_read: new Set(['ticketId', 'reason']),
  ticket_db_find_similar: new Set(['ticketId', 'queryText', 'company', 'errorCode', 'reason']),
  support_kb_search: new Set(['query', 'company', 'topK', 'reason']),
  support_kb_read: new Set(['path', 'reason']),
  support_kb_grep: new Set(['pattern', 'company', 'reason']),
  web_search_public: new Set(['query', 'reason']),
};

export function hasPrototypePollutionKey(obj: unknown): boolean {
  const seen = new Set<unknown>();
  const walk = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false;
    if (seen.has(node)) return false;
    seen.add(node);
    if (Array.isArray(node)) {
      return node.some(walk);
    }
    for (const k of Object.keys(node as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
        return true;
      }
      if (walk((node as Record<string, unknown>)[k])) {
        return true;
      }
    }
    return false;
  };
  return walk(obj);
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

  const allowedKeys = ALLOWED_PARAM_KEYS[toolName as AllowlistedToolName];
  for (const key of Object.keys(args)) {
    if (!allowedKeys.has(key)) {
      return { valid: false, error: `Unexpected argument '${key}' for tool '${toolName}'.` };
    }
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
