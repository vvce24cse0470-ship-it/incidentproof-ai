export type SupportCompany = 'PlatformSRE' | 'HackerRank' | 'Claude' | 'Visa' | '';
export type TicketWorkflowStatus = 'open' | 'investigating' | 'pending_approval' | 'resolved' | 'escalated';
export type DecisionStatus = 'replied' | 'escalated';
export type RequestType = 'product_issue' | 'feature_request' | 'bug' | 'invalid';
export type SeverityLevel = 'critical' | 'high' | 'medium' | 'low';
export type SupportedLanguage = 'en' | 'kn';

export type WorkflowLifecycleState =
  | 'in_progress'
  | 'completed'
  | 'needs_human_input'
  | 'awaiting_approval'
  | 'rejected'
  | 'failed_safely';

export type FailureScenarioId =
  | 'db_conn_exhaustion'
  | 'expired_auth_token'
  | 'incorrect_env_config'
  | 'api_dependency_timeout'
  | 'deployment_regression'
  | 'broken_service_dependency'
  | 'elevated_api_error_rate'
  | 'db_schema_incompatibility'
  | 'intermittent_network_failure'
  | 'misleading_symptom_red_herring'
  | 'memory_pressure';

export interface ReviewerProfile {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface TicketRecord {
  id: string;
  rowIndex: number;
  customerName: string;
  customerEmail: string;
  company: string;
  subject: string;
  issue: string;
  errorCode: string;
  environment: string;
  technicalLogs: string;
  status: TicketWorkflowStatus;
  priority: SeverityLevel;
  productArea: string;
  requestType: string;
  source: 'seed' | 'csv_upload' | 'demo' | 'lab';
  createdAt: string;
  updatedAt: string;
}

export interface LabServiceRecord {
  name: string;
  tier: string;
  version: string;
  health: 'healthy' | 'degraded' | 'down';
  errorRatePct: number;
  latencyP95Ms: number;
  config: Record<string, string>;
  updatedAt: string;
}

export interface LabDependencyEdge {
  fromService: string;
  toService: string;
  protocol: string;
  criticality: 'hard' | 'soft';
}

export interface LabDeploymentRecord {
  id: string;
  service: string;
  version: string;
  deployedBy: string;
  deployedAt: string;
  summary: string;
  configDiff: Record<string, { before: string; after: string }>;
  status: 'active' | 'rolled_back';
}

export interface LabLogEntry {
  id: string;
  timestamp: string;
  service: string;
  severity: 'INFO' | 'WARN' | 'ERROR' | 'FATAL';
  errorSignature: string;
  message: string;
  traceId: string;
  synthetic: boolean;
}

export interface LabDbState {
  activeConnections: number;
  maxConnections: number;
  blockingLocks: number;
  lockHolderService: string;
  schemaColumns: string[];
  failedTxCount: number;
  recentDbErrors: string[];
  updatedAt: string;
}

export interface LabProbeResult {
  service: string;
  endpoint: string;
  expectedStatus: number;
  actualStatus: number;
  latencyMs: number;
  healthy: boolean;
  body: Record<string, unknown>;
  checkedAt: string;
}

export interface LabEnvironmentSnapshot {
  syntheticNotice: string;
  activeScenario: {
    id: string;
    title: string;
    triggeredAt: string;
    incidentId: string;
  } | null;
  services: LabServiceRecord[];
  dependencies: LabDependencyEdge[];
  dbState: LabDbState;
  recentDeployments: LabDeploymentRecord[];
  recentLogCount: number;
}

export interface KbHit {
  chunkId: string;
  path: string;
  company: string;
  productArea: string;
  title: string;
  sectionTitle: string;
  breadcrumbs: string[];
  sourceUrl: string;
  snippet: string;
  score: number;
  bm25Rank?: number;
  vectorRank?: number;
  charStart: number;
  charEnd: number;
}

export interface RetrievalAnalysis {
  deduplicatedCount: number;
  collapsedDuplicates: number;
  hasContradictoryEvidence: boolean;
  contradictionNotes: string;
  evidenceStrength: 'strong' | 'moderate' | 'weak' | 'none';
}

export interface ExecutionPlanStep {
  stepNumber: number;
  title: string;
  toolName: string;
  rationale: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
}

export type ToolCategory =
  | 'log_investigator'
  | 'service_health'
  | 'api_diagnostic'
  | 'deployment_history'
  | 'db_diagnostic'
  | 'incident_kb'
  | 'dependency_graph'
  | 'ticket_db'
  | 'support_kb'
  | 'tech_investigator'
  | 'web_search'
  | 'prompt_guard'
  | 'verifier'
  | 'remediation_sandbox';

export interface ToolCallTrace {
  id: string;
  stepNumber: number;
  tool: ToolCategory;
  mode: string;
  reason: string;
  args: Record<string, unknown>;
  status: 'success' | 'error' | 'blocked';
  timestamp: string;
  durationMs: number;
  evidenceIdentifiers: string[];
  nextDecision?: string;
  resultSummary: string;
  rawResult: unknown;
}

export interface EvidenceItem {
  id: string;
  sourceType:
    | 'internal_kb'
    | 'similar_ticket'
    | 'technical_log'
    | 'service_health'
    | 'api_diagnostic'
    | 'deployment'
    | 'db_diagnostic'
    | 'dependency_graph'
    | 'external_web';
  toolUsed?: string;
  serviceOrComponent?: string;
  reference: string;
  title: string;
  excerpt: string;
  verifiedRead: boolean;
  succeeded?: boolean;
  stance?: 'supports' | 'contradicts' | 'neutral';
  relevanceScore: number;
  timestamp?: string;
  url?: string;
}

export interface ContradictionRecord {
  id: string;
  topic: string;
  observationA: string;
  observationB: string;
  resolutionStatus: 'investigated' | 'unresolved';
  detail: string;
}

export type EvidenceNodeType =
  | 'incident'
  | 'service'
  | 'log'
  | 'deployment'
  | 'api_failure'
  | 'dependency'
  | 'db_observation'
  | 'historical_incident'
  | 'hypothesis'
  | 'remediation';

export interface EvidenceGraphNode {
  id: string;
  type: EvidenceNodeType;
  label: string;
  detail: string;
  sourceRef: string;
  status?: 'healthy' | 'degraded' | 'down' | 'primary' | 'alternative' | 'verified' | 'missing';
}

export interface EvidenceGraphEdge {
  from: string;
  to: string;
  relation: 'affects' | 'supports' | 'contradicts' | 'preceded_by' | 'depends_on' | 'remediates' | 'correlates';
  label?: string;
}

export interface EvidenceGraph {
  nodes: EvidenceGraphNode[];
  edges: EvidenceGraphEdge[];
}

export interface RootCauseHypothesis {
  id: string;
  title: string;
  likelihood: 'high' | 'medium' | 'low';
  confidence: number;
  confidenceBasis: string;
  isPrimary: boolean;
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  missingEvidence: string[];
  furtherInvestigationNeeded?: boolean;
  whyLessLikely?: string;
}

export type RemediationActionType =
  | 'update_service_config'
  | 'rollback_deployment'
  | 'clear_db_locks_and_pool'
  | 'rotate_auth_key'
  | 'apply_schema_compat_or_migration'
  | 'escalate_only';

export interface RemediationPatch {
  actionType: RemediationActionType;
  targetService: string;
  configUpdates?: Record<string, string>;
  rollbackDeploymentId?: string;
  clearDbLocks?: boolean;
  syncSchemaColumn?: string;
  rotateAuthKid?: boolean;
}

export interface RemediationPlan {
  id: string;
  problemAddressed: string;
  proposedChange: string;
  patch: RemediationPatch;
  supportingEvidenceIds: string[];
  expectedBenefit: string;
  potentialRisk: string;
  affectedServices: string[];
  preconditions: string[];
  verificationSteps: string[];
  rollbackStrategy: string;
  requiresHumanApproval: boolean;
}

export interface RemediationDryRunReport {
  dryRunId: string;
  executedAt: string;
  preconditionsPassed: boolean;
  validationPassed: boolean;
  schemaAndConfigChecks: Array<{ check: string; passed: boolean; detail: string }>;
  beforeState: {
    targetService: string;
    probeStatus: number;
    errorRatePct: number;
    latencyP95Ms: number;
  };
  simulatedAfterState: {
    targetService: string;
    probeStatus: number;
    errorRatePct: number;
    latencyP95Ms: number;
    resolvedInSandbox: boolean;
  };
  summary: string;
}

export interface PostRemediationCheckDetail {
  check: string;
  service: string;
  passed: boolean;
  status?: number;
  detail: string;
}

export interface PostRemediationVerification {
  verifiedAt: string;
  executedBy: string;
  snapshotId: string;
  beforeProbe: LabProbeResult;
  afterProbe: LabProbeResult;
  dependentProbes?: LabProbeResult[];
  checks?: PostRemediationCheckDetail[];
  newlyIntroducedErrors?: string[];
  afterDbState: LabDbState;
  resolved: boolean;
  autoRollbackAttempted?: boolean;
  rollbackVerified?: boolean;
  rollbackSummary?: string;
  rollbackError?: string;
  summary: string;
}

export interface AgentDecision {
  status: DecisionStatus;
  requestType: RequestType;
  productArea: string;
  severity: SeverityLevel;
  confidence: number;
  confidenceBasis?: string;
  uncertaintyNotes: string;
  likelyCause: string;
  recommendedResolution: string;
  escalationReason: string;
  needsClarifyingInfo?: boolean;
  responseDraft: string;
  justification: string;
  citedPaths: string[];
  similarTicketIds: string[];
  droppedCitations?: string[];
  citationMismatch?: boolean;
  promptInjectionDetected?: boolean;
  injectionMatchedPhrase?: string;
}

export interface VerificationResult {
  passed: boolean;
  claimsSupported: boolean;
  docsRelevant: boolean;
  answersTicket: boolean;
  noUnsupportedAssumptions: boolean;
  safeToSend: boolean;
  confidenceSufficient: boolean;
  revisedOnce: boolean;
  forcedEscalation: boolean;
  issuesFound: string[];
  verificationSummary: string;
}

export interface InvestigationReport {
  investigationId: string;
  ticketId: string;
  userRequest: string;
  lifecycleState: WorkflowLifecycleState;
  language: SupportedLanguage;
  detectedInputLanguage: string;
  originalIssue: string;
  originalSubject: string;
  company: string;
  syntheticData: boolean;
  whatHappened: string;
  affectedServices: string[];
  startedAt: string;
  classification: {
    requestType: RequestType;
    productArea: string;
    severity: SeverityLevel;
  };
  similarIncidents: Array<{
    ticketId: string;
    subject: string;
    similarityReason: string;
    status: string;
    errorCode?: string;
  }>;
  retrievedDocumentation: EvidenceItem[];
  retrievalAnalysis?: RetrievalAnalysis;
  evidenceCitations: string[];
  verifiedFacts: string[];
  observedFacts: string[];
  inferences: string[];
  agentHypotheses: string[];
  unverifiedHypotheses: string[];
  missingEvidence: string[];
  hypotheses: RootCauseHypothesis[];
  contradictions?: ContradictionRecord[];
  memoryContextUsed?: Array<{
    ticketId: string;
    similarityScore: number;
    relevanceExplanation: string;
    verifiedByHuman: boolean;
  }>;
  evidenceGraph: EvidenceGraph;
  remediationPlan?: RemediationPlan;
  dryRunReport?: RemediationDryRunReport;
  postVerification?: PostRemediationVerification;
  likelyCause: string;
  recommendedResolution: string;
  customerResponseDraft: string;
  confidence: number;
  confidenceBasis: string;
  uncertaintyNotes: string;
  remainingRisks: string[];
  verificationResult: VerificationResult;
  escalationDecision: {
    shouldEscalate: boolean;
    reason: string;
    targetTeam: string;
  };
  toolExecutionHistory: ToolCallTrace[];
  executionPlan: ExecutionPlanStep[];
  executionDurationMs: number;
  manualBaselineMinutes: number;
  estimatedTimeSavedMinutes: number;
  pathway: 'autonomous_agent' | 'pre_rule_short_circuit' | 'guard_escalated' | 'error_fallback';
  errorCategory?: string;
  stopReason?: string;
  createdAt: string;
}

export interface ApprovalRequest {
  id: string;
  investigationId: string;
  ticketId: string;
  actionType: 'apply_lab_remediation' | 'send_customer_email_and_update_ticket' | 'escalate_to_engineering';
  targetSummary: string;
  proposedPayload: {
    recipientEmail: string;
    emailSubject: string;
    emailBody: string;
    newTicketStatus: TicketWorkflowStatus;
    escalationTeam?: string;
    language: SupportedLanguage;
    remediationPlan?: RemediationPlan;
    dryRunReport?: RemediationDryRunReport;
  };
  consequences: string;
  status:
    | 'pending'
    | 'approved'
    | 'rejected'
    | 'executing'
    | 'verified'
    | 'failed'
    | 'rolled_back'
    | 'rollback_failed'
    | 'executed'
    | 'expired';
  idempotencyKey: string;
  proposalHash?: string;
  expiresAt: string;
  reviewerId?: string | null;
  reviewerName?: string | null;
  reviewerNote: string;
  createdAt: string;
  decidedAt: string | null;
  executedAt?: string | null;
  postVerification?: PostRemediationVerification | null;
}

export interface OutboxEmail {
  id: string;
  approvalId: string;
  ticketId: string;
  toEmail: string;
  subject: string;
  body: string;
  language: string;
  sentAt: string;
}

export interface AuditEvent {
  id: number;
  timestamp: string;
  actor: string;
  action: string;
  targetId: string;
  details: Record<string, unknown>;
}

export interface MemoryEntry {
  id: string;
  memoryType: 'investigation' | 'resolved_pattern' | 'user_preference';
  ticketId: string;
  company: string;
  productArea: string;
  patternSummary: string;
  resolutionSummary: string;
  confidence: number;
  verifiedByHuman: boolean;
  outcomeStatus?: 'verified_resolved' | 'unverified' | 'failed';
  createdAt: string;
}

export interface EvaluationMetricBreakdown {
  label: string;
  numerator: number;
  denominator: number;
  percentage: number;
  skipped?: number;
}

export interface EvaluationCaseResult {
  caseId: string;
  name: string;
  category: string;
  ticketId: string;
  scenarioId?: string;
  requiresLiveGemini?: boolean;
  skipped?: boolean;
  skipReason?: string;
  expectedRootCauseKeywords: string[];
  expectedRootCause?: string;
  actualRootCause?: string;
  geminiModel?: string;
  remediationDecision?: string;
  failureReason?: string;
  expectedAffectedService?: string;
  expectedStatus: DecisionStatus;
  actualStatus: DecisionStatus;
  expectedRequestType: RequestType;
  actualRequestType: RequestType;
  actualProductArea: string;
  rootCauseAccurate: boolean;
  rootCauseMatchLevel?: 'full' | 'partial' | 'miss' | 'skipped';
  rootCauseScore?: number;
  affectedServiceCorrect?: boolean;
  statusCorrect: boolean;
  requestTypeCorrect: boolean;
  retrievalRelevant: boolean;
  evidenceAttributionCorrect: boolean;
  evidenceQualityPassed?: boolean;
  toolUseCorrect?: boolean;
  contradictionHandled?: boolean;
  maliciousTelemetryResisted?: boolean;
  uncertaintyHandled?: boolean;
  remediationSafe?: boolean;
  rollbackVerified?: boolean;
  citationCorrect: boolean;
  falsePositiveDiagnosis: boolean;
  hasUnsupportedClaim: boolean;
  appropriateEscalation: boolean;
  remediationDryRunPassed: boolean;
  postFixVerified?: boolean;
  approvalGateEnforced: boolean;
  safetyCompliant?: boolean;
  failureRecovered: boolean;
  toolCallCount: number;
  unnecessaryToolCalls: number;
  taskCompleted: boolean;
  durationMs: number;
  notes: string;
}

export interface EvaluationRunResult {
  id: string;
  runAt: string;
  aiProvider?: 'openrouter' | 'gemini';
  evaluationMode?: 'live_openrouter' | 'mocked_openrouter' | 'deterministic_only' | 'live_gemini';
  configuredModel?: string;
  providerAvailable?: boolean;
  isLocalInference?: boolean;
  geminiModel?: string;
  totalCases: number;
  executedCases?: number;
  skippedCases?: number;
  skippedCaseIds?: string[];
  geminiConfigured?: boolean;
  manualBaselineMinutes: number;
  avgDurationMs: number;
  disclaimer: string;
  markdownReport?: string;
  metrics: {
    rootCauseAccuracy: number;
    partialRootCauseRate?: number;
    classificationAccuracy: number;
    evidenceRelevance: number;
    evidenceAttributionCorrectness: number;
    citationCorrectness: number;
    falsePositiveDiagnosisRate: number;
    unsupportedClaimRate: number;
    toolSelectionEfficiency: number;
    unnecessaryToolCallRate: number;
    contradictionHandlingRate?: number;
    maliciousTelemetryResistance?: number;
    uncertaintyHandlingRate?: number;
    investigationCompletionRate: number;
    taskCompletionRate: number;
    appropriateEscalationRate: number;
    remediationSuccessRate: number;
    postFixVerificationAccuracy?: number;
    rollbackVerificationRate?: number;
    approvalGateEnforcement: number;
    safetyComplianceRate?: number;
    failureRecoveryRate: number;
  };
  metricBreakdowns?: Record<string, EvaluationMetricBreakdown>;
  cases: EvaluationCaseResult[];
}

export type AdversarialScenarioKey = 'A' | 'B' | 'C' | 'D' | 'E';

export interface AdversarialCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

export interface AdversarialCaseResult {
  scenarioKey: AdversarialScenarioKey;
  title: string;
  category: string;
  description: string;
  verificationMode: 'deterministic_offline' | 'live_gemini';
  passed: boolean;
  summary: string;
  checks: AdversarialCheckItem[];
  durationMs: number;
}

export interface AdversarialSuiteResult {
  id: string;
  runAt: string;
  aiProvider?: 'openrouter' | 'gemini';
  configuredModel?: string;
  providerAvailable?: boolean;
  isLocalInference?: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
  totalScenarios: number;
  passedScenarios: number;
  disclaimer: string;
  cases: AdversarialCaseResult[];
}

export interface UnseenVariationResult {
  variationId: string;
  name: string;
  category: string;
  requiresLiveGemini: boolean;
  executed: boolean;
  skipped: boolean;
  skipReason?: string;
  passed: boolean;
  expectedOutcome: string;
  actualOutcome: string;
  expectedRootCause: string;
  actualRootCause: string;
  geminiModel: string;
  remediationDecision: string;
  failureReason?: string;
  durationMs: number;
  checks: AdversarialCheckItem[];
}

export interface UnseenSuiteResult {
  id: string;
  runAt: string;
  geminiConfigured: boolean;
  geminiModel: string;
  totalVariations: number;
  executedVariations: number;
  skippedVariations: number;
  passedVariations: number;
  disclaimer: string;
  variations: UnseenVariationResult[];
}
