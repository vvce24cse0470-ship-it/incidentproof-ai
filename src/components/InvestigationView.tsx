import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  GitBranch,
  Layers,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { ReportExportFormat } from '../App';
import { UI_COPY } from '../i18n';
import {
  ApprovalRequest,
  EvidenceGraphNode,
  EvidenceItem,
  InvestigationReport,
  LabStatePayload,
  NavScreen,
  RootCauseHypothesis,
  SupportedLanguage,
} from '../types';
import {
  downloadReportCsv,
  downloadReportJson,
  downloadReportMarkdown,
  downloadReportPdf,
  formatQualitativeConfidence,
} from '../utils/exportReport';

interface Props {
  report: InvestigationReport | null;
  allReports: InvestigationReport[];
  labState: LabStatePayload | null;
  approvals?: ApprovalRequest[];
  language: SupportedLanguage;
  preferredReportFormat?: ReportExportFormat;
  compactTraceView?: boolean;
  onSelectReport: (r: InvestigationReport) => void;
  onNavigate: (screen: NavScreen) => void;
}

const LIFECYCLE_LABELS: Record<string, { label: string; color: string }> = {
  completed: { label: 'Completed & Verified', color: 'text-emerald-400' },
  awaiting_approval: { label: 'Awaiting SRE Approval Gate', color: 'text-amber-400' },
  needs_human_input: { label: 'Needs Clarifying Input', color: 'text-amber-300' },
  failed_safely: { label: 'Failed Safely (Escalated)', color: 'text-rose-400' },
  rejected: { label: 'Rejected', color: 'text-rose-400' },
  in_progress: { label: 'In Progress', color: 'text-sky-400' },
};

const TOPOLOGY_POSITIONS: Record<string, { x: number; y: number }> = {
  'checkout-web': { x: 95, y: 120 },
  'api-gateway': { x: 265, y: 120 },
  'auth-service': { x: 455, y: 42 },
  'payment-api': { x: 455, y: 190 },
  'payment-db': { x: 665, y: 95 },
  'stripe-adapter': { x: 665, y: 190 },
  'fraud-engine': { x: 665, y: 270 },
  'worker-billing': { x: 455, y: 280 },
};

type EvidenceFilter = 'all' | 'logs' | 'deployments' | 'api_probes' | 'db' | 'runbooks';

function matchesEvidenceFilter(ev: EvidenceItem, filter: EvidenceFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'logs') return ev.sourceType === 'technical_log';
  if (filter === 'deployments') return ev.sourceType === 'deployment';
  if (filter === 'api_probes') return ev.sourceType === 'api_diagnostic' || ev.sourceType === 'service_health';
  if (filter === 'db') return ev.sourceType === 'db_diagnostic' || ev.sourceType === 'dependency_graph';
  if (filter === 'runbooks') {
    return ev.sourceType === 'internal_kb' || ev.sourceType === 'similar_ticket' || ev.sourceType === 'external_web';
  }
  return true;
}

const NODE_TYPE_LABELS: Record<EvidenceGraphNode['type'], string> = {
  incident: 'Incident',
  service: 'Affected Service',
  log: 'Log Evidence',
  deployment: 'Deployment Diff',
  api_failure: 'HTTP Probe / Health',
  dependency: 'Dependency Edge',
  db_observation: 'DB Diagnostic',
  historical_incident: 'Runbook / Prior Case',
  hypothesis: 'Root-Cause Hypothesis',
  remediation: 'Remediation Plan',
};

export const InvestigationView: React.FC<Props> = ({
  report,
  allReports,
  labState,
  approvals,
  language,
  preferredReportFormat = 'markdown',
  compactTraceView = false,
  onSelectReport,
  onNavigate,
}) => {
  const copy = UI_COPY[language];
  const [selectedHypothesisId, setSelectedHypothesisId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<EvidenceGraphNode | null>(null);
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>('all');
  const [evidenceQuery, setEvidenceQuery] = useState<string>('');
  const [expandedTimelineId, setExpandedTimelineId] = useState<string | null>(null);

  const hypotheses: RootCauseHypothesis[] = useMemo(() => {
    if (!report) return [];
    if (report.hypotheses && report.hypotheses.length > 0) return report.hypotheses;
    return [
      {
        id: 'H1',
        title: report.likelyCause || 'Primary hypothesis',
        likelihood: report.confidence >= 0.75 ? 'high' : report.confidence >= 0.5 ? 'medium' : 'low',
        confidence: report.confidence,
        confidenceBasis: report.confidenceBasis || 'Derived from collected tool evidence.',
        isPrimary: true,
        supportingEvidenceIds: report.evidenceCitations || [],
        contradictingEvidenceIds: [],
        missingEvidence: report.missingEvidence || [],
      },
    ];
  }, [report]);

  const activeHypothesis =
    hypotheses.find((h) => h.id === selectedHypothesisId) || hypotheses.find((h) => h.isPrimary) || hypotheses[0] || null;

  const filteredEvidence = useMemo(() => {
    if (!report) return [];
    const q = evidenceQuery.trim().toLowerCase();
    return report.retrievedDocumentation.filter((ev) => {
      if (!matchesEvidenceFilter(ev, evidenceFilter)) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.reference.toLowerCase().includes(q) ||
        ev.excerpt.toLowerCase().includes(q) ||
        ev.sourceType.toLowerCase().includes(q)
      );
    });
  }, [report, evidenceFilter, evidenceQuery]);

  if (!report) {
    return (
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-slate-100">{copy.nav.investigation}</h2>
        <p className="text-sm text-slate-400">
          Run an investigation in the Investigation Console to inspect the interactive Evidence Graph, competing
          hypotheses, 4-way fact discipline, and sandbox remediation verification.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('workspace')}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
        >
          Open Investigation Console
        </button>
      </div>
    );
  }

  const v = report.verificationResult;
  const lc = LIFECYCLE_LABELS[report.lifecycleState] || {
    label: report.lifecycleState || 'Completed',
    color: 'text-slate-300',
  };
  const affectedSet = new Set(report.affectedServices || []);
  const observedFacts = report.observedFacts?.length ? report.observedFacts : report.verifiedFacts || [];
  const inferences = report.inferences || [];
  const unverifiedHypotheses = report.unverifiedHypotheses?.length
    ? report.unverifiedHypotheses
    : report.agentHypotheses || [];
  const missingEvidence = report.missingEvidence || [];
  const remainingRisks = report.remainingRisks || [];

  const graphNodes = report.evidenceGraph?.nodes || [];
  const graphEdges = report.evidenceGraph?.edges || [];
  const linkedApproval = approvals?.find((a) => a.investigationId === report.investigationId);

  const groupedGraphNodes = [
    {
      title: 'Incident & Affected Services',
      nodes: graphNodes.filter((n) => n.type === 'incident' || n.type === 'service'),
    },
    {
      title: 'Telemetry, Logs & Live Probes',
      nodes: graphNodes.filter((n) => n.type === 'log' || n.type === 'api_failure' || n.type === 'db_observation'),
    },
    {
      title: 'Deployments, Dependencies & Runbooks',
      nodes: graphNodes.filter(
        (n) => n.type === 'deployment' || n.type === 'dependency' || n.type === 'historical_incident'
      ),
    },
    {
      title: 'Hypotheses & Safe Remediation',
      nodes: graphNodes.filter((n) => n.type === 'hypothesis' || n.type === 'remediation'),
    },
  ];

  const isHighlightedSupport = (node: EvidenceGraphNode) => {
    if (!activeHypothesis) return false;
    return (
      activeHypothesis.supportingEvidenceIds.includes(node.sourceRef) ||
      activeHypothesis.supportingEvidenceIds.includes(node.id) ||
      (node.type === 'hypothesis' && node.sourceRef === activeHypothesis.id)
    );
  };

  const isHighlightedContradict = (node: EvidenceGraphNode) => {
    if (!activeHypothesis) return false;
    return (
      activeHypothesis.contradictingEvidenceIds.includes(node.sourceRef) ||
      activeHypothesis.contradictingEvidenceIds.includes(node.id)
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Report Switcher + PDF/CSV/JSON Export Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-slate-800 pb-5">
        <div>
          <div className="text-xs text-slate-400 font-mono flex flex-wrap items-center gap-2">
            <span>{report.investigationId}</span>
            <span>·</span>
            <span>{report.ticketId}</span>
            <span>·</span>
            <span>{report.company}</span>
            <span>·</span>
            <span>Measured {(report.executionDurationMs / 1000).toFixed(2)}s</span>
            <span>vs {report.manualBaselineMinutes}m manual</span>
            <span>·</span>
            <span className={lc.color}>{lc.label}</span>
            {report.syntheticData && <span className="text-sky-400">[SYNTHETIC LAB]</span>}
            {report.errorCategory && <span className="text-rose-400">[{report.errorCategory}]</span>}
            {report.stopReason && <span className="text-slate-400">[Stop: {report.stopReason}]</span>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100 mt-1">{report.originalSubject}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allReports.length > 1 && (
            <select
              value={report.investigationId}
              onChange={(e) => {
                const found = allReports.find((r) => r.investigationId === e.target.value);
                if (found) {
                  setSelectedHypothesisId(null);
                  setSelectedNode(null);
                  onSelectReport(found);
                }
              }}
              className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
            >
              {allReports.map((r) => (
                <option key={r.investigationId} value={r.investigationId}>
                  {r.ticketId} · {r.investigationId.slice(-6)} ·{' '}
                  {r.postVerification?.resolved
                    ? 'Verified Fixed'
                    : r.escalationDecision.shouldEscalate
                    ? 'Escalated'
                    : 'Remediation Ready'}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => downloadReportMarkdown(report, linkedApproval)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
              preferredReportFormat === 'markdown'
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{copy.actions.downloadMarkdown}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadReportPdf(report, linkedApproval)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
              preferredReportFormat === 'pdf'
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{copy.actions.downloadPdf}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadReportCsv(report)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
              preferredReportFormat === 'csv'
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{copy.actions.downloadCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadReportJson(report, linkedApproval)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
              preferredReportFormat === 'json'
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{copy.actions.downloadJson}</span>
          </button>
        </div>
      </div>

      {/* Post-Remediation Live Verification Banner */}
      {report.postVerification && (
        <div
          className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            report.postVerification.resolved
              ? 'border-emerald-500/40 bg-emerald-950/25'
              : 'border-amber-500/40 bg-amber-950/25'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Post-Remediation Live Verification Completed ({report.postVerification.snapshotId})</span>
            </div>
            <p className="text-xs text-slate-300">{report.postVerification.summary}</p>
            <div className="text-[11px] font-mono text-slate-400">
              Before: HTTP {report.postVerification.beforeProbe.actualStatus} ({report.postVerification.beforeProbe.latencyMs}ms) →
              After: HTTP {report.postVerification.afterProbe.actualStatus} ({report.postVerification.afterProbe.latencyMs}ms) ·
              {report.postVerification.checks ? ` ${report.postVerification.checks.filter((c) => c.passed).length}/${report.postVerification.checks.length} checks passed · ` : ' '}
              Approved by {report.postVerification.executedBy}
            </div>
            {report.postVerification.autoRollbackAttempted && (
              <div className="text-xs font-mono text-amber-300">
                {report.postVerification.rollbackSummary}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer shrink-0"
          >
            View Snapshot & Rollback
          </button>
        </div>
      )}

      {/* Classification, Approval Status, Affected Services & Confidence Basis Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-4">
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">Investigation Decision</div>
          <div
            className={`mt-1 text-base font-semibold ${
              report.postVerification?.resolved
                ? 'text-emerald-400'
                : report.postVerification && !report.postVerification.resolved
                ? 'text-rose-400'
                : report.escalationDecision.shouldEscalate
                ? 'text-rose-400'
                : 'text-sky-400'
            }`}
          >
            {report.postVerification?.resolved
              ? 'Verified Fixed'
              : report.postVerification && !report.postVerification.resolved
              ? 'Fix Failed Verification'
              : report.escalationDecision.shouldEscalate
              ? 'Escalated'
              : 'Fix Validated (Gated)'}
          </div>
        </div>
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">Approval Gate</div>
          <div
            className={`mt-1 text-sm font-mono font-semibold ${
              linkedApproval?.status === 'verified'
                ? 'text-emerald-400'
                : linkedApproval?.status === 'failed' || linkedApproval?.status === 'rejected'
                ? 'text-rose-400'
                : linkedApproval?.status === 'pending' || linkedApproval?.status === 'expired'
                ? 'text-amber-400'
                : 'text-sky-400'
            }`}
          >
            {linkedApproval
              ? linkedApproval.status === 'pending'
                ? 'AWAITING APPROVAL'
                : linkedApproval.status === 'verified'
                ? 'VERIFIED'
                : linkedApproval.status === 'executed'
                ? 'DISPATCHED'
                : linkedApproval.status.toUpperCase()
              : report.lifecycleState === 'failed_safely'
              ? 'ESCALATED'
              : 'NOT QUEUED'}
          </div>
        </div>
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">{copy.report.affectedServices}</div>
          <div className="mt-1 text-xs font-mono text-slate-100 truncate">
            {report.affectedServices?.length ? report.affectedServices.join(', ') : report.classification.productArea}
          </div>
        </div>
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">Category</div>
          <div className="mt-1 text-sm font-mono text-slate-100 truncate">{report.classification.requestType}</div>
        </div>
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">{copy.report.severity}</div>
          <div
            className={`mt-1 text-sm font-semibold uppercase ${
              report.classification.severity === 'critical' || report.classification.severity === 'high'
                ? 'text-rose-400'
                : 'text-amber-400'
            }`}
          >
            {report.classification.severity}
          </div>
        </div>
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">{copy.report.confidenceBand}</div>
          <div className="mt-1 text-base font-mono text-sky-400 font-semibold">
            {formatQualitativeConfidence(report.confidence, report.missingEvidence?.length || 0).band}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {formatQualitativeConfidence(report.confidence, report.missingEvidence?.length || 0).detail}
          </div>
        </div>
      </div>

      {/* Executive Summary + Confidence Basis */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">{copy.report.whatHappenedSection}</h2>
          {report.confidenceBasis && (
            <span className="text-xs text-slate-400 font-mono">Basis: {report.confidenceBasis}</span>
          )}
        </div>
        <p className="text-sm text-slate-200 leading-relaxed">{report.whatHappened || report.originalIssue}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800">
          <div>
            <div className="text-xs font-medium text-slate-400">{copy.report.likelyCause}</div>
            <p className="text-sm text-slate-200 mt-1 leading-relaxed">{report.likelyCause}</p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">{copy.report.recommendedRemediation}</div>
            <p className="text-sm text-slate-200 mt-1 leading-relaxed">{report.recommendedResolution}</p>
          </div>
        </div>
      </div>

      {/* Telemetry Contradictions + Verified Historical Memory Matches */}
      {((report.contradictions && report.contradictions.length > 0) ||
        (report.memoryContextUsed && report.memoryContextUsed.length > 0)) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {report.contradictions && report.contradictions.length > 0 && (
            <div className="bg-[#0F172A] border border-amber-500/40 rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Detected Telemetry Contradictions ({report.contradictions.length})</span>
              </div>
              <div className="space-y-2.5 text-xs">
                {report.contradictions.map((c) => (
                  <div key={c.id} className="p-3 rounded bg-slate-950 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-amber-300">{c.id} · {c.topic}</span>
                      <span className={c.resolutionStatus === 'investigated' ? 'text-emerald-400' : 'text-rose-400'}>
                        {c.resolutionStatus.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-slate-300">Signal A: {c.observationA}</div>
                    <div className="text-slate-300">Signal B: {c.observationB}</div>
                    <div className="text-slate-400">{c.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.memoryContextUsed && report.memoryContextUsed.length > 0 && (
            <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Verified Historical Memory Matches ({report.memoryContextUsed.length})</span>
              </div>
              <div className="space-y-2.5 text-xs">
                {report.memoryContextUsed.map((mem) => (
                  <div key={mem.ticketId} className="p-3 rounded bg-slate-950 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-sky-400">{mem.ticketId}</span>
                      <span className="text-emerald-400">
                        {Math.round(mem.similarityScore * 100)}% similarity · HUMAN VERIFIED
                      </span>
                    </div>
                    <div className="text-slate-300">{mem.relevanceExplanation}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Service Dependency Topology SVG */}
      {labState && labState.snapshot.services.length > 0 && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Service Dependency Topology (Synthetic Microservice Lab)
              </h2>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
              <span className="text-emerald-400">Healthy</span>
              <span className="text-amber-400">Degraded</span>
              <span className="text-rose-400">Down</span>
              <span className="text-sky-400">Highlighted = Impacted in Report</span>
            </div>
          </div>
          <div className="overflow-x-auto bg-slate-950 border border-slate-800 rounded-lg p-3">
            <svg viewBox="0 0 770 320" className="w-full min-w-[640px] h-64">
              <defs>
                <marker
                  id="arrowHead"
                  markerWidth="8"
                  markerHeight="6"
                  refX="7"
                  refY="3"
                  orient="auto"
                >
                  <polygon points="0 0, 8 3, 0 6" fill="#475569" />
                </marker>
              </defs>
              {labState.snapshot.dependencies.map((edge, idx) => {
                const p1 = TOPOLOGY_POSITIONS[edge.fromService];
                const p2 = TOPOLOGY_POSITIONS[edge.toService];
                if (!p1 || !p2) return null;
                const activeEdge = affectedSet.has(edge.fromService) || affectedSet.has(edge.toService);
                return (
                  <g key={`${edge.fromService}-${edge.toService}-${idx}`}>
                    <line
                      x1={p1.x + 54}
                      y1={p1.y}
                      x2={p2.x - 56}
                      y2={p2.y}
                      stroke={activeEdge ? '#38BDF8' : '#334155'}
                      strokeWidth={activeEdge ? 2 : 1.25}
                      strokeDasharray={edge.criticality === 'soft' ? '4 3' : undefined}
                      markerEnd="url(#arrowHead)"
                    />
                  </g>
                );
              })}
              {labState.snapshot.services.map((svc) => {
                const pos = TOPOLOGY_POSITIONS[svc.name];
                if (!pos) return null;
                const impacted = affectedSet.has(svc.name);
                const strokeColor =
                  svc.health === 'down'
                    ? '#F43F5E'
                    : svc.health === 'degraded'
                    ? '#F59E0B'
                    : impacted
                    ? '#38BDF8'
                    : '#10B981';
                return (
                  <g key={svc.name} transform={`translate(${pos.x - 55}, ${pos.y - 24})`}>
                    <rect
                      width="110"
                      height="48"
                      rx="6"
                      fill="#0F172A"
                      stroke={strokeColor}
                      strokeWidth={impacted ? 2.2 : 1.2}
                    />
                    <text
                      x="55"
                      y="20"
                      textAnchor="middle"
                      fill="#F1F5F9"
                      fontSize="10.5"
                      fontFamily="ui-monospace, monospace"
                      fontWeight="600"
                    >
                      {svc.name}
                    </text>
                    <text
                      x="55"
                      y="36"
                      textAnchor="middle"
                      fill={
                        svc.health === 'down' ? '#FB7185' : svc.health === 'degraded' ? '#FBBF24' : '#34D399'
                      }
                      fontSize="9.5"
                      fontFamily="ui-monospace, monospace"
                    >
                      {svc.health.toUpperCase()} · {svc.errorRatePct}%
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Interactive Competing Hypotheses + Evidence Graph */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              {copy.report.competingHypotheses} ({hypotheses.length})
            </h2>
            <span className="text-[11px] text-slate-400">Click to highlight graph evidence</span>
          </div>
          <div className="space-y-3">
            {hypotheses.map((hyp, idx) => {
              const selected = activeHypothesis?.id === hyp.id;
              return (
                <button
                  key={hyp.id}
                  type="button"
                  onClick={() => setSelectedHypothesisId(hyp.id)}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                    selected
                      ? 'border-sky-500 bg-sky-950/25'
                      : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-sky-400">
                      #{idx + 1} · {hyp.id} · {hyp.isPrimary ? 'PRIMARY' : 'ALTERNATIVE'}
                    </span>
                    <span className="font-mono text-slate-200 font-semibold uppercase">
                      {hyp.likelihood} likelihood
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-100">{hyp.title}</div>
                  <div className="text-xs text-slate-400">Basis: {hyp.confidenceBasis}</div>
                  {hyp.whyLessLikely && (
                    <div className="text-xs text-amber-300">Why less likely: {hyp.whyLessLikely}</div>
                  )}
                  <div className="text-[11px] font-mono text-emerald-400/90">
                    Supporting ({hyp.supportingEvidenceIds.length}):{' '}
                    {hyp.supportingEvidenceIds.length > 0 ? hyp.supportingEvidenceIds.join(', ') : 'None'}
                  </div>
                  {hyp.contradictingEvidenceIds.length > 0 && (
                    <div className="text-[11px] font-mono text-rose-400/90">
                      Contradicting ({hyp.contradictingEvidenceIds.length}): {hyp.contradictingEvidenceIds.join(', ')}
                    </div>
                  )}
                  {hyp.missingEvidence && hyp.missingEvidence.length > 0 && (
                    <div className="text-[11px] text-amber-200/90">
                      Missing evidence: {hyp.missingEvidence.join('; ')}
                    </div>
                  )}
                  <div className="text-[11px] font-mono text-slate-500">
                    Further investigation needed: {hyp.furtherInvestigationNeeded ? 'Yes' : 'No'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Evidence Graph Explorer */}
        <div className="lg:col-span-7 bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                {copy.report.evidenceGraph} ({graphNodes.length} nodes · {graphEdges.length} edges)
              </h2>
            </div>
            {activeHypothesis && (
              <span className="text-[11px] font-mono text-sky-400">Highlighting: {activeHypothesis.id}</span>
            )}
          </div>

          {graphNodes.length === 0 ? (
            <p className="text-xs text-slate-400">No structured evidence graph nodes captured for this run.</p>
          ) : (
            <div className="space-y-4">
              {/* Visual Causal Evidence Graph SVG */}
              <div className="overflow-x-auto bg-slate-950 border border-slate-800 rounded-lg p-3">
                <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-400 mb-2">
                  <span className="text-rose-400">● Incident / Failing Service</span>
                  <span className="text-sky-400">● Evidence & Telemetry</span>
                  <span className="text-emerald-400">● Confirmed Primary Hypothesis / Verified Fix</span>
                  <span className="text-amber-400">● Unverified Alternative Hypothesis</span>
                </div>
                {(() => {
                  const colDefs = [
                    { x: 15, items: graphNodes.filter((n) => n.type === 'incident' || n.type === 'service').slice(0, 5) },
                    {
                      x: 205,
                      items: graphNodes
                        .filter((n) => ['log', 'api_failure', 'db_observation', 'deployment', 'dependency', 'historical_incident'].includes(n.type))
                        .slice(0, 6),
                    },
                    { x: 405, items: graphNodes.filter((n) => n.type === 'hypothesis').slice(0, 4) },
                    { x: 595, items: graphNodes.filter((n) => n.type === 'remediation').slice(0, 2) },
                  ];
                  const posMap = new Map<string, { x: number; y: number }>();
                  colDefs.forEach((col) => {
                    col.items.forEach((n, idx) => {
                      posMap.set(n.id, { x: col.x, y: 18 + idx * 46 });
                    });
                  });
                  const maxRows = Math.max(1, ...colDefs.map((c) => c.items.length));
                  const svgH = Math.max(170, maxRows * 46 + 24);
                  return (
                    <svg viewBox={`0 0 760 ${svgH}`} className="w-full min-w-[620px]" style={{ height: `${Math.min(290, svgH)}px` }}>
                      {graphEdges.map((edge, idx) => {
                        const p1 = posMap.get(edge.from);
                        const p2 = posMap.get(edge.to);
                        if (!p1 || !p2) return null;
                        const stroke =
                          edge.relation === 'supports'
                            ? '#10B981'
                            : edge.relation === 'contradicts'
                            ? '#F43F5E'
                            : edge.relation === 'remediates'
                            ? '#38BDF8'
                            : '#475569';
                        return (
                          <line
                            key={`${edge.from}-${edge.to}-${idx}`}
                            x1={p1.x + 150}
                            y1={p1.y + 17}
                            x2={p2.x}
                            y2={p2.y + 17}
                            stroke={stroke}
                            strokeWidth={1.4}
                            strokeDasharray={edge.relation === 'contradicts' ? '4 3' : undefined}
                            opacity={0.75}
                          />
                        );
                      })}
                      {graphNodes.map((n) => {
                        const pos = posMap.get(n.id);
                        if (!pos) return null;
                        const isSel = selectedNode?.id === n.id;
                        const stroke =
                          isSel
                            ? '#38BDF8'
                            : n.type === 'hypothesis' && n.status === 'primary'
                            ? '#10B981'
                            : n.type === 'hypothesis'
                            ? '#F59E0B'
                            : n.status === 'down'
                            ? '#F43F5E'
                            : n.type === 'remediation'
                            ? '#38BDF8'
                            : '#334155';
                        return (
                          <g
                            key={n.id}
                            transform={`translate(${pos.x}, ${pos.y})`}
                            onClick={() => setSelectedNode(n)}
                            className="cursor-pointer"
                          >
                            <rect
                              width="150"
                              height="34"
                              rx="5"
                              fill="#0F172A"
                              stroke={stroke}
                              strokeWidth={isSel ? 2 : 1.2}
                              strokeDasharray={n.type === 'hypothesis' && n.status !== 'primary' ? '4 2' : undefined}
                            />
                            <text x="8" y="13" fill="#94A3B8" fontSize="8.5" fontFamily="ui-monospace, monospace">
                              {(NODE_TYPE_LABELS[n.type] || n.type).slice(0, 22)}
                            </text>
                            <text x="8" y="26" fill="#F1F5F9" fontSize="9.5" fontFamily="ui-monospace, monospace">
                              {n.label.slice(0, 21)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {groupedGraphNodes.map((group) => (
                <div key={group.title} className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wide text-slate-400">
                    {group.title} ({group.nodes.length})
                  </div>
                  {group.nodes.length === 0 ? (
                    <div className="text-xs text-slate-600">None in this run</div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {group.nodes.map((node) => {
                        const sup = isHighlightedSupport(node);
                        const con = isHighlightedContradict(node);
                        const isSelected = selectedNode?.id === node.id;
                        return (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => setSelectedNode(node)}
                            className={`w-full text-left p-2 rounded border text-xs transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-sky-400 bg-sky-950/30'
                                : sup
                                ? 'border-emerald-500/50 bg-emerald-950/20'
                                : con
                                ? 'border-rose-500/50 bg-rose-950/20'
                                : 'border-slate-800 bg-[#0F172A] hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] text-sky-400 truncate">
                                {NODE_TYPE_LABELS[node.type] || node.type}
                              </span>
                              {node.status && (
                                <span
                                  className={`font-mono text-[10px] uppercase ${
                                    node.status === 'down'
                                      ? 'text-rose-400'
                                      : node.status === 'degraded' || node.status === 'alternative'
                                      ? 'text-amber-400'
                                      : 'text-emerald-400'
                                  }`}
                                >
                                  {node.status}
                                </span>
                              )}
                            </div>
                            <div className="font-medium text-slate-200 truncate mt-0.5">{node.label}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
              </div>
            </div>
          )}

          {selectedNode && (
            <div className="p-3.5 rounded-lg bg-slate-950 border border-sky-500/40 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sky-400">
                  {selectedNode.id} · {NODE_TYPE_LABELS[selectedNode.type] || selectedNode.type}
                </span>
                <span className="font-mono text-slate-400 break-all">{selectedNode.sourceRef}</span>
              </div>
              <div className="text-sm font-semibold text-slate-100">{selectedNode.label}</div>
              <p className="text-slate-300 leading-relaxed">{selectedNode.detail}</p>
              <div className="pt-1 text-[11px] font-mono text-slate-400">
                Connected edges:{' '}
                {graphEdges
                  .filter((e) => e.from === selectedNode.id || e.to === selectedNode.id)
                  .map((e) => `${e.from} —[${e.relation}]→ ${e.to}`)
                  .join(' | ') || 'root node'}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4-Way Evidence Discipline */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-400">
            {copy.report.observedFacts} ({observedFacts.length})
          </h3>
          {observedFacts.length === 0 ? (
            <p className="text-xs text-slate-500">No direct observations recorded.</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
              {observedFacts.map((f, idx) => (
                <li key={idx}>{f}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-sky-400">
            {copy.report.inferences} ({inferences.length})
          </h3>
          {inferences.length === 0 ? (
            <p className="text-xs text-slate-500">No derived causal inferences listed.</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
              {inferences.map((inf, idx) => (
                <li key={idx}>{inf}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-400">
            {copy.report.unverifiedHypotheses} ({unverifiedHypotheses.length})
          </h3>
          {unverifiedHypotheses.length === 0 ? (
            <p className="text-xs text-slate-500">No unverified hypotheses remaining.</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
              {unverifiedHypotheses.map((h, idx) => (
                <li key={idx}>{h}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rose-400">
            {copy.report.missingEvidenceRisks} ({missingEvidence.length + remainingRisks.length})
          </h3>
          {missingEvidence.length === 0 && remainingRisks.length === 0 ? (
            <p className="text-xs text-slate-500">{report.uncertaintyNotes || 'No missing evidence flagged.'}</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
              {missingEvidence.map((m, idx) => (
                <li key={`m-${idx}`}>{m}</li>
              ))}
              {remainingRisks.map((r, idx) => (
                <li key={`r-${idx}`} className="text-amber-200">
                  Risk: {r}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Remediation Plan + Sandbox Dry-Run Verification + Quality Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  {copy.report.proposedRemediation}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('approvals')}
                className="text-xs text-sky-400 hover:underline font-medium cursor-pointer"
              >
                {copy.report.openApprovalsGate}
              </button>
            </div>

            {report.remediationPlan ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded bg-slate-950 border border-slate-800">
                  <div>
                    <span className="text-slate-400">Action Type: </span>
                    <span className="font-mono text-sky-400">{report.remediationPlan.patch.actionType}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Target Service: </span>
                    <span className="font-mono text-slate-100">{report.remediationPlan.patch.targetService}</span>
                  </div>
                  <div className="sm:col-span-2 text-slate-200">
                    <span className="text-slate-400">Proposed Change: </span>
                    {report.remediationPlan.proposedChange}
                  </div>
                  <div className="text-emerald-300/90">
                    <span className="text-slate-400">Expected Impact: </span>
                    {report.remediationPlan.expectedBenefit}
                  </div>
                  <div className="text-amber-300/90">
                    <span className="text-slate-400">Potential Risk: </span>
                    {report.remediationPlan.potentialRisk}
                  </div>
                  {report.remediationPlan.patch.configUpdates && (
                    <div className="sm:col-span-2 font-mono text-[11px] text-sky-300">
                      <span className="text-slate-400">Config Patch: </span>
                      {JSON.stringify(report.remediationPlan.patch.configUpdates)}
                    </div>
                  )}
                  <div className="sm:col-span-2 text-slate-300">
                    <span className="text-slate-400">{copy.report.humanApprovalReq}: </span>
                    <span className={report.remediationPlan.requiresHumanApproval ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                      {report.remediationPlan.requiresHumanApproval ? copy.report.yesRequired : copy.report.noNotRequired}
                    </span>
                  </div>
                  <div className="sm:col-span-2 text-slate-300">
                    <span className="text-slate-400">Rollback Strategy: </span>
                    {report.remediationPlan.rollbackStrategy}
                  </div>
                  {report.remediationPlan.preconditions.length > 0 && (
                    <div className="sm:col-span-2 text-slate-300">
                      <span className="text-slate-400 block mb-1">{copy.report.preconditions}:</span>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-300">
                        {report.remediationPlan.preconditions.map((pre, idx) => (
                          <li key={idx}>{pre}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {report.remediationPlan.verificationSteps.length > 0 && (
                    <div className="sm:col-span-2 text-slate-300">
                      <span className="text-slate-400 block mb-1">{copy.report.verificationSteps}:</span>
                      <ul className="list-disc pl-4 space-y-0.5 text-emerald-300/90">
                        {report.remediationPlan.verificationSteps.map((vs, idx) => (
                          <li key={idx}>{vs}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {report.dryRunReport && (
                  <div
                    className={`p-3.5 rounded-lg border space-y-2 ${
                      report.dryRunReport.validationPassed
                        ? 'border-emerald-500/40 bg-emerald-950/20'
                        : 'border-rose-500/40 bg-rose-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-100">
                        Sandbox Dry-Run ({report.dryRunReport.dryRunId})
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          report.dryRunReport.validationPassed ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {report.dryRunReport.validationPassed ? 'DRY-RUN PASSED' : 'DRY-RUN FAILED'}
                      </span>
                    </div>
                    <p className="text-slate-300">{report.dryRunReport.summary}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                      <div className="p-2 rounded bg-slate-950 border border-slate-800">
                        Before: HTTP {report.dryRunReport.beforeState.probeStatus} ·{' '}
                        {report.dryRunReport.beforeState.errorRatePct}% err ·{' '}
                        {report.dryRunReport.beforeState.latencyP95Ms}ms
                      </div>
                      <div className="p-2 rounded bg-slate-950 border border-slate-800 text-emerald-300">
                        Sandbox After: HTTP {report.dryRunReport.simulatedAfterState.probeStatus} ·{' '}
                        {report.dryRunReport.simulatedAfterState.errorRatePct}% err ·{' '}
                        {report.dryRunReport.simulatedAfterState.latencyP95Ms}ms
                      </div>
                    </div>
                    <div className="space-y-1 pt-1">
                      {report.dryRunReport.schemaAndConfigChecks.map((chk, i) => (
                        <div key={i} className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-300">{chk.check}: {chk.detail}</span>
                          <span className={chk.passed ? 'text-emerald-400 font-mono' : 'text-rose-400 font-mono'}>
                            {chk.passed ? 'PASS' : 'FAIL'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No automated lab remediation patch queued for this investigation (manual review or customer response path).
              </p>
            )}
          </div>

          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-200">
              Incident Summary / Response Draft ({report.language === 'kn' ? 'Kannada' : 'English'})
            </h2>
            <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
              {report.customerResponseDraft}
            </div>
          </div>
        </div>

        {/* Right: Quality Verification + Searchable Evidence Explorer + Similar Incidents */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">{copy.report.qualityVerification}</h2>
              {v.passed ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                  <ShieldCheck className="w-4 h-4" /> Passed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-400">
                  <ShieldAlert className="w-4 h-4" /> Escalated by Guard
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">{v.verificationSummary}</p>
            <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
              {[
                ['Claims Grounded', v.claimsSupported],
                ['Evidence Relevant', v.docsRelevant],
                ['Addresses Incident', v.answersTicket],
                ['No Assumptions', v.noUnsupportedAssumptions],
                ['Safe to Execute', v.safeToSend],
                ['Confidence Met', v.confidenceSufficient],
              ].map(([label, ok]) => (
                <div key={String(label)} className="flex items-center justify-between py-1.5 border-b border-slate-800/60">
                  <span className="text-slate-400">{label}</span>
                  <span className={ok ? 'text-emerald-400 font-mono' : 'text-rose-400 font-mono'}>
                    {ok ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Searchable, Filterable Evidence Explorer */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-200">
                {copy.report.evidenceExplorer} ({filteredEvidence.length}/{report.retrievedDocumentation.length})
              </h2>
              {report.retrievalAnalysis && (
                <span className="text-[11px] font-mono text-slate-400">
                  Strength: {report.retrievalAnalysis.evidenceStrength}
                </span>
              )}
            </div>

            {report.retrievalAnalysis?.hasContradictoryEvidence && (
              <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-950/30 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Divergent / Competing Signal: </span>
                  {report.retrievalAnalysis.contradictionNotes}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={evidenceQuery}
                  onChange={(e) => setEvidenceQuery(e.target.value)}
                  placeholder="Filter evidence by tool, ID, or excerpt..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 placeholder:text-slate-600"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['logs', 'Logs'],
                    ['deployments', 'Deployments'],
                    ['api_probes', 'API Probes'],
                    ['db', 'DB / Deps'],
                    ['runbooks', 'Runbooks / KB'],
                  ] as Array<[EvidenceFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEvidenceFilter(key)}
                    className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                      evidenceFilter === key
                        ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {report.toolExecutionHistory.some((t) => t.status === 'error' || t.status === 'blocked') && (
              <div className="px-3 py-2 rounded border border-amber-500/35 bg-amber-950/25 text-xs text-amber-200 space-y-1">
                <div className="font-semibold">
                  Unavailable / Blocked Telemetry Probes (
                  {report.toolExecutionHistory.filter((t) => t.status === 'error' || t.status === 'blocked').length})
                </div>
                {report.toolExecutionHistory
                  .filter((t) => t.status === 'error' || t.status === 'blocked')
                  .map((t) => (
                    <div key={t.id} className="font-mono text-[11px] text-amber-300/90">
                      #{t.stepNumber} {t.tool} ({t.status.toUpperCase()}): {t.resultSummary}
                    </div>
                  ))}
              </div>
            )}

            {filteredEvidence.length === 0 ? (
              <p className="text-xs text-slate-500">No matching evidence entries.</p>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-96 overflow-y-auto pr-1">
                {filteredEvidence.map((ev) => (
                  <div key={ev.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="font-mono text-sky-400 truncate">{ev.sourceType}</span>
                        {ev.toolUsed && (
                          <span className="font-mono text-[10px] text-slate-400 truncate">via {ev.toolUsed}</span>
                        )}
                        {ev.serviceOrComponent && (
                          <span className="font-mono text-[10px] text-slate-300 truncate">[{ev.serviceOrComponent}]</span>
                        )}
                        {ev.timestamp && (
                          <span className="font-mono text-[10px] text-slate-500 truncate">{ev.timestamp}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono text-[10px] ${
                            ev.succeeded === false
                              ? 'text-rose-400'
                              : ev.verifiedRead
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                          }`}
                        >
                          {ev.succeeded === false ? 'FAILED' : ev.verifiedRead ? 'CONFIRMED' : 'UNVERIFIED'}
                        </span>
                        {ev.stance && (
                          <span
                            className={`font-mono text-[10px] uppercase ${
                              ev.stance === 'supports'
                                ? 'text-emerald-400'
                                : ev.stance === 'contradicts'
                                ? 'text-rose-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {ev.stance}
                          </span>
                        )}
                        {report.evidenceCitations.includes(ev.reference) && (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3 h-3" /> Cited
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-sm font-medium text-slate-200">{ev.title}</div>
                    <div className="text-[11px] font-mono text-slate-500 break-all">{ev.reference}</div>
                    <p className="text-xs text-slate-400 line-clamp-3">{ev.excerpt}</p>
                    {ev.url && (
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline pt-1"
                      >
                        <span>Source Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Similar Incidents */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-200">
              {copy.report.similarIncidents} ({report.similarIncidents.length})
            </h2>
            {report.similarIncidents.length === 0 ? (
              <p className="text-xs text-slate-500">No similar historical tickets matched.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {report.similarIncidents.map((sim) => (
                  <div key={sim.ticketId} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex justify-between">
                      <span className="font-mono text-sky-400">{sim.ticketId}</span>
                      <span className="text-slate-400">{sim.status}</span>
                    </div>
                    <div className="text-slate-200 font-medium">{sim.subject}</div>
                    <div className="text-slate-500">{sim.similarityReason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Chronological Observation & Tool Execution Timeline */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              {copy.report.timelineTitle} ({report.toolExecutionHistory.length})
            </h2>
          </div>
          {report.startedAt && (
            <span className="text-[11px] font-mono text-slate-400">
              Started: {new Date(report.startedAt).toLocaleString()}
            </span>
          )}
        </div>
        {report.toolExecutionHistory.length === 0 ? (
          <p className="text-xs text-slate-400">{copy.report.timelineEmpty}</p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {report.toolExecutionHistory.map((tr) => {
              const isExpanded = expandedTimelineId === tr.id;
              return (
                <div key={tr.id} className="py-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setExpandedTimelineId(isExpanded ? null : tr.id)}
                    className="w-full text-left flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-slate-500">#{tr.stepNumber}</span>
                        <span className="font-mono text-sky-400">
                          {tr.tool}.{tr.mode}
                        </span>
                        <span
                          className={`font-mono ${
                            tr.status === 'success'
                              ? 'text-emerald-400'
                              : tr.status === 'blocked'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {tr.status.toUpperCase()}
                        </span>
                        {tr.timestamp && (
                          <span className="font-mono text-[10px] text-slate-500">
                            {new Date(tr.timestamp).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-400">
                        <span className="text-slate-500">Why: </span>
                        {tr.reason}
                      </div>
                      <div className="text-slate-200">
                        <span className="text-slate-500">Result: </span>
                        {tr.resultSummary}
                      </div>
                      {!compactTraceView && tr.nextDecision && (
                        <div className="text-[11px] text-sky-300/90">
                          <span className="text-slate-500">Next decision: </span>
                          {tr.nextDecision}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-slate-400">
                      <span>{tr.durationMs}ms</span>
                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                  {isExpanded && (
                    <div className="mt-2 ml-4 p-3 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 space-y-1.5 overflow-x-auto">
                      <div>
                        <span className="text-slate-500">Args: </span>
                        {JSON.stringify(tr.args)}
                      </div>
                      {tr.nextDecision && (
                        <div className="text-sky-300">
                          <span className="text-slate-500">Next decision: </span>
                          {tr.nextDecision}
                        </div>
                      )}
                      {tr.evidenceIdentifiers && tr.evidenceIdentifiers.length > 0 && (
                        <div className="text-emerald-300">
                          <span className="text-slate-500">Evidence IDs: </span>
                          {tr.evidenceIdentifiers.join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
