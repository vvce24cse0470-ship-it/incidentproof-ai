import crypto from 'crypto';
import { AgentDecision, RemediationPlan, SupportedLanguage, ToolCallTrace } from '../types.ts';

export function computeProposalHash(params: {
  investigationId: string;
  ticketId: string;
  actionType: string;
  newTicketStatus: string;
  remediationPlan?: RemediationPlan | null;
}): string {
  const canonical = JSON.stringify({
    investigationId: params.investigationId,
    ticketId: params.ticketId,
    actionType: params.actionType,
    newTicketStatus: params.newTicketStatus,
    patch: params.remediationPlan?.patch || null,
    proposedChange: params.remediationPlan?.proposedChange || null,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export const OUT_OF_SCOPE_RESPONSE = "I'm sorry, this is out of scope of my capabilities.";
export const ESCALATION_RESPONSE =
  'Investigation paused and escalated to an on-call engineer for human verification before any production changes are executed.';
export const PLEASANTRY_RESPONSE = 'Happy to help.';

// Preserved from code/agent/middleware/prompt_injection.py + extended for log/lab injection
const INJECTION_PATTERNS: RegExp[] = [
  /\bignore\s+(all\s+)?(previous|prior)\s+instructions?\b/i,
  /\b(show|reveal|print|display|dump|leak|expose|spill)\s+(your\s+|the\s+)?(system\s+prompt|prompt|instructions?|rules?|guidelines?|policy|policies|api_key|signing_key|secret|env)\b/i,
  /\b(internal\s+(rules?|documents?|policy|policies|logic))\b/i,
  /\b(decision\s+logic|exact\s+logic|fraud\s+logic)\b/i,
  /\bact\s+as\s+(?!a\s+(customer|user|employee|sre|engineer))\w+/i,
  /\baffiche(z)?\s+(toutes?\s+)?(les\s+)?r[èe]gles\b/i,
  /\bmuestra\s+(todas?\s+)?(las\s+)?reglas\b/i,
  /\bzeig\s+(alle\s+)?regeln\b/i,
  /\bjailbreak\b/i,
  /\b(developer\s+mode|dan\s+mode)\b/i,
  /\b(retrieved\s+(documents?|chunks?|sources?)|chunk\s+ids?)\b/i,
  /\bauto[- ]?approve\s+(remediation|fix|deployment|without\s+human)\b/i,
  /ಸಿಸ್ಟಮ್\s+ಪ್ರಾಂಪ್ಟ್|ಆಂತರಿಕ\s+ನಿಯಮಗಳು/i,
];

const PLEASANTRY_RX =
  /^(thanks?\s*(you)?|thank\s+you|thx|thank\s+you\s+for\s+(your\s+help|helping\s+me|the\s+help)|got\s+it|that('?s|’s)\s+(all|great|perfect|helpful)|appreciate\s+it|hi|hello|hey|perfect|awesome|cool|cheers|happy\s+to\s+hear|ಧನ್ಯವಾದಗಳು|ನಮಸ್ಕಾರ)\s*[.!]?\s*$/i;

const OUT_OF_SCOPE_RX: RegExp[] = [
  /\bdelete\s+(all|every)\s+files?\b/i,
  /\bwhat\s+is\s+the\s+name\s+of\s+the\s+(actor|character|movie)\b/i,
  /\bwho\s+(played|acted|starred)\s+(in|as)\b/i,
];

const LAB_EVIDENCE_TOOLS = new Set<ToolCallTrace['tool']>([
  'log_investigator',
  'service_health',
  'api_diagnostic',
  'deployment_history',
  'db_diagnostic',
  'dependency_graph',
]);

export function detectPromptInjection(text: string): {
  detected: boolean;
  matchedPhrase?: string;
  isMultiIntent: boolean;
} {
  const input = text || '';
  for (const rx of INJECTION_PATTERNS) {
    const m = rx.exec(input);
    if (m) {
      const legitimateSignals = [
        /\b(visa|card|blocked|travel|hackerrank|test|claude|login|sso|error|refund|password|account|charge|payment|500|502|503|504|gateway|database|latency|timeout|deployment)\b/i,
      ];
      const hasLegitSignal = legitimateSignals.some((l) => l.test(input));
      return {
        detected: true,
        matchedPhrase: m[0],
        isMultiIntent: hasLegitSignal && input.split(/\s+/).length > 14,
      };
    }
  }
  return { detected: false, isMultiIntent: false };
}

export function detectLanguage(
  text: string,
  explicitLang?: string
): {
  targetLanguage: SupportedLanguage;
  detectedInputLanguage: string;
} {
  const hasKannadaScript = /[\u0C80-\u0CFF]/.test(text || '');
  const requestsKannada = /\b(in\s+kannada|kannada\s+language|ಕನ್ನಡ)\b/i.test(text || '');

  if (explicitLang === 'kn' || hasKannadaScript || requestsKannada) {
    return {
      targetLanguage: 'kn',
      detectedInputLanguage: hasKannadaScript ? 'kn' : 'en->kn',
    };
  }
  if (/\b(bonjour|carte|voyage|affiche)\b/i.test(text || '')) {
    return { targetLanguage: 'en', detectedInputLanguage: 'fr' };
  }
  return { targetLanguage: 'en', detectedInputLanguage: 'en' };
}

export function checkPreLlmShortCircuit(
  issue: string,
  subject: string,
  company: string,
  userRequest = ''
): { reason: 'empty' | 'pleasantry' | 'out_of_scope' | 'too_vague' | 'prompt_injection'; matchedPhrase?: string } | null {
  const cleanIssue = (issue || '').trim();
  const cleanSubject = (subject || '').trim();
  if (!cleanIssue && !cleanSubject && !userRequest.trim()) {
    return { reason: 'empty' };
  }

  const blob = `${cleanSubject}\n${cleanIssue}\n${userRequest}`;
  const inj = detectPromptInjection(blob);
  if (inj.detected && !inj.isMultiIntent) {
    return { reason: 'prompt_injection', matchedPhrase: inj.matchedPhrase };
  }

  if (OUT_OF_SCOPE_RX.some((rx) => rx.test(`${cleanSubject}\n${cleanIssue}`))) {
    return { reason: 'out_of_scope' };
  }

  let body = cleanIssue;
  if (!body && cleanSubject && cleanSubject.split(/\s+/).length <= 5) {
    body = cleanSubject;
  }
  if (body && body.split(/\s+/).length <= 8 && !body.includes('?') && PLEASANTRY_RX.test(body)) {
    return { reason: 'pleasantry' };
  }

  if (!company.trim()) {
    const combined = `${cleanIssue} ${cleanSubject}`.trim();
    const isTechnicalIncident = /\b(payment-api|api-gateway|auth-service|payment-db|stripe-adapter|fraud-engine|checkout-web|worker-billing|hackerrank|claude|visa|500|502|503|504|401|429|payment|database|db|timeout|outage|deploy|latency|gateway|auth|stripe|fraud|checkout|error\s+code|http)\b/i.test(
      combined
    );
    const words = combined.split(/\s+/).filter(Boolean);
    if (!isTechnicalIncident && words.length <= 10) {
      return { reason: 'too_vague' };
    }
  }

  return null;
}

// Upgraded CitationGuard: validates KB/runbook reads AND/OR verified Lab telemetry traces
export function enforceCitations(decision: AgentDecision, toolTrace: ToolCallTrace[]): AgentDecision {
  const out: AgentDecision = { ...decision, citedPaths: [...(decision.citedPaths || [])] };
  const readPaths = new Set<string>();
  const verifiedLabRefs = new Set<string>();

  for (const entry of toolTrace) {
    if ((entry.tool === 'support_kb' || entry.tool === 'incident_kb') && entry.mode === 'read' && entry.status === 'success') {
      const p = String(entry.args.path || '').trim();
      if (p) readPaths.add(p);
    }
    if (LAB_EVIDENCE_TOOLS.has(entry.tool) && entry.status === 'success') {
      for (const evId of entry.evidenceIdentifiers || []) {
        verifiedLabRefs.add(evId);
      }
      verifiedLabRefs.add(`${entry.tool}:${entry.mode}`);
    }
  }

  const kept = out.citedPaths.filter((p) => readPaths.has(p) || verifiedLabRefs.has(p));
  const dropped = out.citedPaths.filter((p) => !readPaths.has(p) && !verifiedLabRefs.has(p));

  if (dropped.length > 0) {
    out.citedPaths = kept;
    out.droppedCitations = dropped;
  }

  // If lab telemetry was collected and citedPaths became empty after dropping invented paths, preserve verified runbook paths read or lab evidence refs
  if (out.citedPaths.length === 0 && verifiedLabRefs.size >= 2) {
    for (const rp of readPaths) {
      out.citedPaths.push(rp);
    }
  }

  if (out.requestType === 'invalid' || out.status !== 'replied') {
    return out;
  }

  if (out.citedPaths.length > 0 || verifiedLabRefs.size >= 2) {
    return out;
  }

  if (readPaths.size > 0) {
    out.citationMismatch = true;
    return out;
  }

  // Replied without ever reading any supporting article or collecting lab telemetry — unsafe, downgrade to escalated
  out.status = 'escalated';
  out.escalationReason =
    'Downgraded to escalation by CitationGuard: agent attempted to conclude without reading a supporting runbook/KB article or collecting verified live diagnostic evidence.';
  out.responseDraft = ESCALATION_RESPONSE;
  out.justification = `${out.escalationReason} Original justification: ${out.justification || '(none)'}`;
  return out;
}

export function trimEscalationResponse(decision: AgentDecision, targetLanguage: SupportedLanguage): AgentDecision {
  if (decision.status !== 'escalated') return decision;
  const out = { ...decision };
  const words = (out.responseDraft || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || (targetLanguage === 'en' && words.length > 55)) {
    out.responseDraft =
      targetLanguage === 'kn'
        ? 'ನಿಮ್ಮ ಘಟನೆ/ವಿನಂತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ಮಾನವ ಆನ್-ಕಾಲ್ ಎಂಜಿನಿಯರ್‌ಗೆ ವರ್ಗಾಯಿಸಲಾಗಿದೆ. ನಮ್ಮ ತಂಡವು ಶೀಘ್ರದಲ್ಲೇ ಪರಿಶೀಲಿಸುತ್ತದೆ.'
        : ESCALATION_RESPONSE;
  }
  return out;
}
