import React, { useState } from 'react';
import { Activity, ArrowRight, Clock, RefreshCw, ShieldAlert, ShieldCheck, Zap } from 'lucide-react';
import { UI_COPY } from '../i18n';
import {
  DashboardData,
  FailureScenarioId,
  InvestigationReport,
  LabProbeResult,
  LabStatePayload,
  NavScreen,
  SupportedLanguage,
} from '../types';
import { formatQualitativeConfidence } from '../utils/exportReport';

interface Props {
  data: DashboardData | null;
  labState: LabStatePayload | null;
  investigations: InvestigationReport[];
  language: SupportedLanguage;
  onRefreshAll: () => Promise<void>;
  onNavigate: (screen: NavScreen) => void;
  onSelectInvestigation: (inv: InvestigationReport) => void;
  onLaunchScenarioInConsole: (prompt: string, ticketId: string) => void;
}

export const DashboardView: React.FC<Props> = ({
  data,
  labState,
  investigations,
  language,
  onRefreshAll,
  onNavigate,
  onSelectInvestigation,
  onLaunchScenarioInConsole,
}) => {
  const copy = UI_COPY[language];
  const m = data?.metrics;
  const conf = data?.confidenceDistribution || { high: 0, medium: 0, low: 0 };
  const confTotal = Math.max(1, conf.high + conf.medium + conf.low);

  const [busyScenario, setBusyScenario] = useState<string | null>(null);
  const [injectMaliciousLog, setInjectMaliciousLog] = useState<boolean>(false);
  const [probeMap, setProbeMap] = useState<Record<string, LabProbeResult>>({});
  const [labFeedback, setLabFeedback] = useState<string | null>(null);
  const [labError, setLabError] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState<string>('');
  const [expandedAudit, setExpandedAudit] = useState<boolean>(false);
  const [fullAuditEvents, setFullAuditEvents] = useState<
    Array<{ id: number; timestamp: string; actor: string; action: string; targetId: string; details: Record<string, unknown> }>
  >([]);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);

  const avgSeconds = m && m.avgInvestigationMs > 0 ? `${(m.avgInvestigationMs / 1000).toFixed(1)}s` : '—';
  const savedDisplay = m ? `${m.estimatedTimeSavedMinutes} min` : '0 min';

  const snapshot = labState?.snapshot;
  const catalog = labState?.catalog || [];

  const handleLoadFullAudit = async (targetFilter = auditFilter) => {
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (targetFilter.trim()) params.set('target', targetFilter.trim());
      const resp = await fetch(`/api/audit?${params.toString()}`, { credentials: 'include' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      setFullAuditEvents(payload.events || []);
      setExpandedAudit(true);
    } catch (err) {
      setLabError(err instanceof Error ? `Failed to load audit log: ${err.message}` : 'Failed to load audit log.');
    } finally {
      setAuditLoading(false);
    }
  };

  const handleProbeService = async (serviceName: string) => {
    setLabError(null);
    try {
      const resp = await fetch(`/api/lab/probe/${encodeURIComponent(serviceName)}`, { credentials: 'include' });
      const body = await resp.json();
      if (body.probe) {
        setProbeMap((prev) => ({ ...prev, [serviceName]: body.probe }));
      } else {
        setLabError(body.error || `Probe failed for ${serviceName}.`);
      }
    } catch (err) {
      setLabError(err instanceof Error ? `Probe error (${serviceName}): ${err.message}` : 'Probe request failed.');
    }
  };

  const handleTriggerScenario = async (scenarioId: FailureScenarioId, launchInConsole = false) => {
    setBusyScenario(scenarioId);
    setLabFeedback(null);
    setLabError(null);
    try {
      const resp = await fetch('/api/lab/trigger', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'IncidentProof',
        },
        body: JSON.stringify({ scenarioId, injectMaliciousLog, createTicket: true }),
      });
      const res = await resp.json();
      if (!resp.ok) {
        setLabError(res.error || 'Failed to trigger failure scenario.');
        return;
      }
      setProbeMap({});
      await onRefreshAll();
      const spec = catalog.find((c) => c.id === scenarioId);
      setLabFeedback(
        `Triggered synthetic scenario "${spec?.title || scenarioId}" (${res.incidentTicketId || 'lab'}).${
          injectMaliciousLog ? ' Adversarial log-injection payload included.' : ''
        }`
      );
      if (launchInConsole && spec) {
        onLaunchScenarioInConsole(spec.promptTemplate, res.incidentTicketId || '');
      }
    } catch (err) {
      setLabError(err instanceof Error ? err.message : 'Network error triggering scenario.');
    } finally {
      setBusyScenario(null);
    }
  };

  const handleResetLab = async () => {
    setBusyScenario('reset');
    setLabFeedback(null);
    setLabError(null);
    try {
      const resp = await fetch('/api/lab/reset', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'IncidentProof' },
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        setLabError(errData.error || 'Failed to reset Incident Lab.');
        return;
      }
      setProbeMap({});
      await onRefreshAll();
      setLabFeedback('Incident Lab restored to healthy baseline across all 8 microservices and payment-db.');
    } catch (err) {
      setLabError(err instanceof Error ? err.message : 'Network error resetting Incident Lab.');
    } finally {
      setBusyScenario(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800 pb-6">
        <div>
          <p className="text-xs text-slate-400 mb-1">
            {copy.dashboard.subtitlePrefix}: {m?.manualBaselineMinutes ?? 28} min/incident
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">{copy.nav.dashboard}</h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={handleResetLab}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{copy.dashboard.restoreHealthy}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{copy.dashboard.openConsole}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Synthetic Notice & Active Scenario Banner */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-[11px] font-mono text-sky-400 uppercase tracking-wider">
            {snapshot?.syntheticNotice || 'CONTROLLED SYNTHETIC INCIDENT LAB — No live production infrastructure altered'}
          </div>
          <div className="text-sm text-slate-200">
            Active Lab State:{' '}
            {snapshot?.activeScenario ? (
              <span className="font-semibold text-rose-400">
                {snapshot.activeScenario.title} ({snapshot.activeScenario.incidentId})
              </span>
            ) : (
              <span className="font-semibold text-emerald-400">All 8 Services Nominal (Healthy Baseline)</span>
            )}
          </div>
        </div>
        {snapshot && (
          <div className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
            DB Conns: {snapshot.dbState.activeConnections}/{snapshot.dbState.maxConnections} · Locks:{' '}
            {snapshot.dbState.blockingLocks} · Logs: {snapshot.recentLogCount}
          </div>
        )}
      </div>

      {labError && (
        <div className="px-4 py-2.5 rounded-lg border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300">
          {labError}
        </div>
      )}

      {labFeedback && (
        <div className="px-4 py-2.5 rounded-lg border border-sky-500/40 bg-sky-950/30 text-xs text-sky-200">
          {labFeedback}
        </div>
      )}

      {/* Live Service Mesh Health Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-100">
            {copy.dashboard.liveServiceHealth} ({snapshot?.services.length || 0} Services)
          </h2>
          <span className="text-xs text-slate-400">Click Probe to hit live `/api/lab/probe/:service` endpoint</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(snapshot?.services || []).map((svc) => {
            const probe = probeMap[svc.name];
            const healthColor =
              svc.health === 'healthy'
                ? 'text-emerald-400'
                : svc.health === 'degraded'
                ? 'text-amber-400'
                : 'text-rose-400';
            return (
              <div key={svc.name} className="bg-[#0F172A] border border-slate-800 rounded-lg p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-mono font-semibold text-slate-100">{svc.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {svc.tier} · {svc.version}
                    </div>
                  </div>
                  <span className={`text-xs font-mono font-semibold uppercase ${healthColor}`}>
                    {svc.health}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums pt-1 border-t border-slate-800/70">
                  <div>
                    <span className="text-slate-500 block text-[10px]">ERR RATE</span>
                    <span className={svc.errorRatePct > 5 ? 'text-rose-400' : 'text-slate-200'}>
                      {svc.errorRatePct}%
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">P95 LATENCY</span>
                    <span className={svc.latencyP95Ms > 500 ? 'text-amber-400' : 'text-slate-200'}>
                      {svc.latencyP95Ms}ms
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => handleProbeService(svc.name)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded border border-slate-700 bg-slate-950 text-sky-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <Activity className="w-3 h-3" />
                    <span>{copy.dashboard.probeHttp}</span>
                  </button>
                  {probe && (
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        probe.healthy ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      HTTP {probe.actualStatus} ({probe.latencyMs}ms)
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Controlled Failure Injection Controls */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {copy.dashboard.injectionLabTitle} ({catalog.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Trigger realistic microservice outages (config diffs, DB locks, memory/GC bloat, expired JWKS keys, red herrings) and watch the agent investigate live telemetry.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={injectMaliciousLog}
              onChange={(e) => setInjectMaliciousLog(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-sky-500"
            />
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Include Prompt-Injection Log Payload</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {catalog.map((sc) => {
            const isActive = snapshot?.activeScenario?.id === sc.id;
            return (
              <div
                key={sc.id}
                className={`p-3.5 rounded-lg border flex flex-col justify-between gap-3 ${
                  isActive ? 'border-rose-500/50 bg-rose-950/15' : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-sky-400">{sc.expectedTargetService}</span>
                    <span className="font-mono uppercase text-slate-400">
                      {sc.isRedHerring ? 'RED HERRING · ' : ''}
                      {sc.severity}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-100 mt-0.5">{sc.title}</div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{sc.description}</p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyScenario !== null}
                    onClick={() => handleTriggerScenario(sc.id, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Zap className="w-3 h-3 text-amber-400" />
                    <span>{busyScenario === sc.id ? 'Injecting...' : copy.dashboard.triggerFailure}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyScenario !== null}
                    onClick={() => handleTriggerScenario(sc.id, true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
                  >
                    <span>{copy.dashboard.triggerInvestigate}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">{copy.metrics.totalTickets}</div>
          <div className="mt-2 text-3xl font-semibold text-slate-100 font-mono tabular-nums">
            {m?.totalTickets ?? 0}
          </div>
          <div className="mt-2 text-xs text-slate-500">Lab alerts + support & CSV queue</div>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">{copy.metrics.investigated}</div>
          <div className="mt-2 text-3xl font-semibold text-slate-100 font-mono tabular-nums">
            {m?.ticketsInvestigated ?? 0}
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            {m?.totalInvestigationsRun ?? 0} investigations recorded
          </div>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">{copy.metrics.resolved}</div>
          <div className="mt-2 text-3xl font-semibold text-emerald-400 font-mono tabular-nums">
            {m?.ticketsResolved ?? 0}
          </div>
          <div className="mt-2 text-xs text-slate-500">Post-remediation verified in Lab</div>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">{copy.metrics.humanReview}</div>
          <div className="mt-2 text-3xl font-semibold text-amber-400 font-mono tabular-nums">
            {m?.humanReviewRequired ?? 0}
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            {m?.pendingApprovals ?? 0} pending SRE approval gate
          </div>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{copy.metrics.avgMeasuredTime}</span>
            <Clock className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="mt-2 text-3xl font-semibold text-sky-400 font-mono tabular-nums">{avgSeconds}</div>
          <div className="mt-2 text-xs text-slate-500">Measured end-to-end agent duration</div>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{copy.metrics.estTimeSaved}</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="mt-2 text-3xl font-semibold text-slate-100 font-mono tabular-nums">{savedDisplay}</div>
          <div className="mt-2 text-xs text-slate-500">
            Estimated vs {m?.manualBaselineMinutes ?? 28} min manual SRE baseline
          </div>
        </div>
      </div>

      {/* Confidence + Recent Investigations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#0F172A] border border-slate-800 rounded-lg p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">{copy.metrics.confidenceDist}</h2>
            <p className="text-xs text-slate-400 mt-1">
              Investigations below 70% confidence are blocked from proposing automated patches.
            </p>
            <div className="mt-6 space-y-4">
              {[
                { label: 'High Confidence (80%–100%)', val: conf.high, color: 'bg-emerald-500', text: 'text-emerald-400' },
                { label: 'Medium Confidence (60%–79%)', val: conf.medium, color: 'bg-amber-500', text: 'text-amber-400' },
                { label: 'Low / Escalated (<60%)', val: conf.low, color: 'bg-rose-500', text: 'text-rose-400' },
              ].map((b) => (
                <div key={b.label}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className={`${b.text} font-medium`}>{b.label}</span>
                    <span className="font-mono tabular-nums text-slate-300">{b.val}</span>
                  </div>
                  <div className="h-2.5 bg-slate-900 rounded overflow-hidden">
                    <div className={`h-full ${b.color} transition-all`} style={{ width: `${Math.round((b.val / confTotal) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>Reports Stored: {investigations.length}</span>
            <button onClick={() => onNavigate('evaluation')} className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer">
              Open SRE Benchmark Suite
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 bg-[#0F172A] border border-slate-800 rounded-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-100">{copy.dashboard.recentInvestigations}</h2>
            <button onClick={() => onNavigate('workspace')} className="text-xs text-sky-400 hover:text-sky-300 font-medium cursor-pointer">
              New Investigation
            </button>
          </div>
          {investigations.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No investigations recorded yet. Launch one in the Investigation Console.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Incident</th>
                    <th className="py-2.5 pr-3 font-medium">Affected / Area</th>
                    <th className="py-2.5 pr-3 font-medium">Outcome</th>
                    <th className="py-2.5 pr-3 font-medium text-right">Conf</th>
                    <th className="py-2.5 font-medium text-right">Measured</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {investigations.slice(0, 6).map((inv) => (
                    <tr
                      key={inv.investigationId}
                      onClick={() => {
                        onSelectInvestigation(inv);
                        onNavigate('investigation');
                      }}
                      className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-3 pr-3 font-mono text-xs text-sky-400 whitespace-nowrap">{inv.ticketId}</td>
                      <td className="py-3 pr-3 text-slate-300 truncate max-w-[210px]">
                        {inv.affectedServices?.length ? inv.affectedServices.join(', ') : `${inv.company} · ${inv.classification.productArea}`}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-xs">
                        <span className={inv.escalationDecision.shouldEscalate ? 'text-rose-400 font-medium' : 'text-emerald-400 font-medium'}>
                          {inv.postVerification?.resolved
                            ? 'Verified Resolved'
                            : inv.escalationDecision.shouldEscalate
                            ? 'Escalated'
                            : 'Remediation Ready'}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-xs text-slate-300">
                        {formatQualitativeConfidence(inv.confidence, inv.missingEvidence?.length || 0).band}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-xs text-slate-400">
                        {(inv.executionDurationMs / 1000).toFixed(1)}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Audit Activity Feed */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-100">{copy.metrics.recentActivity}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filter target (e.g. TKT-1042, APR-)..."
              className="px-2.5 py-1 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200 placeholder:text-slate-600"
            />
            <button
              type="button"
              disabled={auditLoading}
              onClick={() => handleLoadFullAudit(auditFilter)}
              className="px-3 py-1 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {auditLoading ? 'Loading...' : expandedAudit ? 'Refresh Full Log' : 'Load Full Audit Log (100)'}
            </button>
          </div>
        </div>
        {(() => {
          const sourceEvents = expandedAudit ? fullAuditEvents : data?.recentActivity || [];
          const q = auditFilter.trim().toLowerCase();
          const filtered = q
            ? sourceEvents.filter(
                (ev) =>
                  ev.targetId.toLowerCase().includes(q) ||
                  ev.action.toLowerCase().includes(q) ||
                  ev.actor.toLowerCase().includes(q)
              )
            : sourceEvents;
          if (filtered.length === 0) {
            return <p className="text-sm text-slate-400">No matching audit events recorded yet.</p>;
          }
          return (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-2 pr-4 font-medium">Timestamp</th>
                    <th className="py-2 pr-4 font-medium">Actor</th>
                    <th className="py-2 pr-4 font-medium">Action</th>
                    <th className="py-2 font-medium">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {(expandedAudit ? filtered : filtered.slice(0, 10)).map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {new Date(ev.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300 font-medium">{ev.actor}</td>
                      <td className="py-2.5 pr-4 text-slate-200 font-mono">{ev.action}</td>
                      <td className="py-2.5 font-mono text-sky-400">{ev.targetId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
