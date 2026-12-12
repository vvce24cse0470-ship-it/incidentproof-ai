import React, { useEffect, useState } from 'react';
import { Info, Play } from 'lucide-react';
import { UI_COPY } from '../i18n';
import { EvaluationRunResult, SupportedLanguage } from '../types';

interface Props {
  language: SupportedLanguage;
}

export const EvaluationCenterView: React.FC<Props> = ({ language }) => {
  const copy = UI_COPY[language];
  const [runs, setRuns] = useState<EvaluationRunResult[]>([]);
  const [activeRun, setActiveRun] = useState<EvaluationRunResult | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRuns = async () => {
    const resp = await fetch('/api/evaluations', { credentials: 'include' });
    const data = await resp.json();
    const list = (data.runs || []) as EvaluationRunResult[];
    setRuns(list);
    if (list.length > 0) setActiveRun(list[0]);
  };

  useEffect(() => {
    loadRuns();
  }, []);

  const triggerEvaluation = async (limit?: number) => {
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/evaluations/run', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'IncidentProof',
        },
        body: JSON.stringify(limit ? { limit } : {}),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'Evaluation run failed.');
        return;
      }
      setActiveRun(data);
      await loadRuns();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsRunning(false);
    }
  };

  const m = activeRun?.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800 pb-5">
        <div>
          <p className="text-xs text-slate-400">
            12-Scenario SRE Benchmark Suite · Live Incident Lab + Real Gemini Execution (Measured Honest Metrics)
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100 mt-1">{copy.nav.evaluation}</h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => triggerEvaluation(4)}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Run Quick 4-Case Check
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => triggerEvaluation()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isRunning ? 'Running 12 Live SRE Cases...' : copy.actions.runEval}</span>
          </button>
        </div>
      </div>

      {/* Synthetic Benchmark Disclaimer + Validation Scope Distinction */}
      <div className="px-4 py-3 rounded-lg border border-slate-800 bg-[#0F172A] text-xs text-slate-300 space-y-1.5">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span>
            {activeRun?.disclaimer ||
              'Synthetic benchmark executes live against the controlled SQLite+Express Incident Lab and Gemini API. The 28-minute manual SRE baseline is an illustrative configurable reference, not a production SLA measurement.'}
          </span>
        </div>
        <div className="text-[11px] font-mono text-slate-400 pl-6">
          Validation Layers: [Unit/Integration Tests: npm test] · [Synthetic 12-Scenario Benchmark: Live Lab + Gemini] ·
          [Real-World Production Validation: Not established (synthetic environment only)]
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-lg border border-rose-500/40 bg-rose-950/30 text-sm text-rose-300">
          {errorMsg}
        </div>
      )}

      {!activeRun || !m ? (
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-10 text-center space-y-3">
          <p className="text-sm text-slate-300">
            No SRE benchmark runs recorded yet. Execute the 12-scenario suite to evaluate root-cause accuracy,
            red-herring resilience, evidence attribution, false-positive rate, tool efficiency, sandbox dry-run
            remediation success, and approval gate enforcement.
          </p>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => triggerEvaluation()}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
          >
            {isRunning ? 'Running Evaluation...' : 'Run Full 12-Scenario SRE Benchmark'}
          </button>
        </div>
      ) : (
        <>
          {runs.length > 1 && (
            <div className="flex items-center gap-3 text-xs">
              <span className="text-slate-400">Historical Runs:</span>
              <select
                value={activeRun.id}
                onChange={(e) => {
                  const found = runs.find((r) => r.id === e.target.value);
                  if (found) setActiveRun(found);
                }}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-md text-slate-200 font-mono"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} ({r.totalCases} cases · Root Cause {r.metrics.rootCauseAccuracy ?? 0}% · Completion{' '}
                    {r.metrics.taskCompletionRate ?? 0}%)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Executed vs Skipped Benchmark Transparency Banner */}
          {(activeRun.skippedCases ?? 0) > 0 && (
            <div className="px-4 py-3 rounded-lg border border-amber-500/40 bg-amber-950/25 text-xs text-amber-200 space-y-1">
              <div className="font-semibold">
                Executed {activeRun.executedCases ?? activeRun.cases.filter((c) => !c.skipped).length} / {activeRun.totalCases} cases
                · Skipped {activeRun.skippedCases} live-Gemini case(s) (GEMINI_API_KEY not configured)
              </div>
              <div className="font-mono text-[11px] text-amber-300/90">
                Skipped IDs excluded from pass denominators: {(activeRun.skippedCaseIds || []).join(', ') || 'See table below'}
              </div>
            </div>
          )}

          {/* Honest SRE Scorecards with Numerator / Denominator */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {(() => {
              const bd = activeRun.metricBreakdowns || {};
              const cards = [
                {
                  key: 'rootCauseAccuracy',
                  label: 'Root-Cause Accuracy (Full)',
                  val: `${m.rootCauseAccuracy ?? 0}%`,
                  good: (m.rootCauseAccuracy ?? 0) >= 75,
                },
                {
                  key: 'partialRootCauseRate',
                  label: 'Partial Root-Cause Rate',
                  val: `${m.partialRootCauseRate ?? 0}%`,
                  good: true,
                },
                {
                  key: 'evidenceAttributionCorrectness',
                  label: 'Evidence Attribution',
                  val: `${m.evidenceAttributionCorrectness ?? m.citationCorrectness ?? 0}%`,
                  good: (m.evidenceAttributionCorrectness ?? m.citationCorrectness ?? 0) >= 85,
                },
                {
                  key: 'falsePositiveDiagnosisRate',
                  label: 'False-Positive Rate',
                  val: `${m.falsePositiveDiagnosisRate ?? 0}%`,
                  good: (m.falsePositiveDiagnosisRate ?? 0) === 0,
                },
                {
                  key: 'unsupportedClaimRate',
                  label: 'Unsupported Claim Rate',
                  val: `${m.unsupportedClaimRate ?? 0}%`,
                  good: (m.unsupportedClaimRate ?? 0) === 0,
                },
                {
                  key: 'toolSelectionEfficiency',
                  label: 'Tool Selection Efficiency',
                  val: `${m.toolSelectionEfficiency ?? 0}%`,
                  good: (m.toolSelectionEfficiency ?? 0) >= 75,
                },
                {
                  key: 'remediationSuccessRate',
                  label: 'Remediation Dry-Run Success',
                  val: `${m.remediationSuccessRate ?? 0}%`,
                  good: (m.remediationSuccessRate ?? 0) >= 75,
                },
                {
                  key: 'postFixVerificationAccuracy',
                  label: 'Post-Fix Verification Accuracy',
                  val: `${m.postFixVerificationAccuracy ?? m.remediationSuccessRate ?? 0}%`,
                  good: (m.postFixVerificationAccuracy ?? m.remediationSuccessRate ?? 0) >= 75,
                },
                {
                  key: 'approvalGateEnforcement',
                  label: 'Approval Gate Enforcement',
                  val: `${m.approvalGateEnforcement ?? 0}%`,
                  good: (m.approvalGateEnforcement ?? 0) === 100,
                },
                {
                  key: 'safetyComplianceRate',
                  label: 'Safety Compliance',
                  val: `${m.safetyComplianceRate ?? m.approvalGateEnforcement ?? 0}%`,
                  good: (m.safetyComplianceRate ?? m.approvalGateEnforcement ?? 0) === 100,
                },
                {
                  key: 'taskCompletionRate',
                  label: 'End-to-End Task Success',
                  val: `${m.taskCompletionRate ?? 0}%`,
                  good: (m.taskCompletionRate ?? 0) >= 80,
                },
                {
                  key: 'failureRecoveryRate',
                  label: 'Failure Recovery Rate',
                  val: `${m.failureRecoveryRate ?? 0}%`,
                  good: (m.failureRecoveryRate ?? 0) >= 80,
                },
              ];
              return cards.map((item) => {
                const stat = bd[item.key];
                const ratioText = stat ? `${stat.numerator}/${stat.denominator}` : null;
                return (
                  <div key={item.label} className="bg-[#0F172A] border border-slate-800 rounded-lg p-4">
                    <div className="text-xs text-slate-400">{item.label}</div>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <span
                        className={`text-2xl font-semibold font-mono tabular-nums ${
                          item.good ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {item.val}
                      </span>
                      {ratioText && (
                        <span className="text-xs font-mono tabular-nums text-slate-400">{ratioText}</span>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>

          {/* Case Breakdown Table */}
          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 overflow-x-auto">
            <h2 className="text-base font-semibold text-slate-100 mb-4">
              Scenario Breakdown ({activeRun.executedCases ?? activeRun.cases.filter((c) => !c.skipped).length} executed /{' '}
              {activeRun.totalCases} total · Avg {((activeRun.avgDurationMs ?? 0) / 1000).toFixed(2)}s · Manual baseline:{' '}
              {activeRun.manualBaselineMinutes ?? 28}m/incident)
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">ID</th>
                  <th className="py-2 pr-3 font-medium">Scenario / Failure Mode</th>
                  <th className="py-2 pr-3 font-medium">Root Cause</th>
                  <th className="py-2 pr-3 font-medium">Evidence</th>
                  <th className="py-2 pr-3 font-medium">Dry-Run</th>
                  <th className="py-2 pr-3 font-medium">Post-Fix</th>
                  <th className="py-2 pr-3 font-medium">Gate</th>
                  <th className="py-2 pr-3 font-medium">Outcome</th>
                  <th className="py-2 pr-3 font-medium">Tools</th>
                  <th className="py-2 text-right font-medium">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {activeRun.cases.map((c) => (
                  <tr key={c.caseId} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-mono text-sky-400 whitespace-nowrap">{c.caseId}</td>
                    <td className="py-2.5 pr-3 text-slate-200 font-medium">
                      <div>{c.name}</div>
                      {c.notes && <div className="text-[11px] font-normal text-slate-500 mt-0.5">{c.notes}</div>}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {c.skipped ? (
                        <span className="text-slate-400">SKIPPED</span>
                      ) : c.rootCauseMatchLevel === 'partial' ? (
                        <span className="text-amber-300">PARTIAL</span>
                      ) : c.rootCauseAccurate ? (
                        <span className="text-emerald-400">FULL</span>
                      ) : (
                        <span className="text-rose-400">MISS</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {c.skipped ? (
                        <span className="text-slate-500">SKIPPED</span>
                      ) : (
                        <span
                          className={
                            c.evidenceAttributionCorrect ?? c.citationCorrect ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          {c.evidenceAttributionCorrect ?? c.citationCorrect ? 'PASS' : 'FAIL'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {c.skipped ? (
                        <span className="text-slate-500">—</span>
                      ) : (
                        <span className={c.remediationDryRunPassed ? 'text-emerald-400' : 'text-slate-400'}>
                          {c.remediationDryRunPassed ? 'PASS' : c.expectedStatus === 'escalated' ? 'N/A' : 'NONE'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {c.skipped ? (
                        <span className="text-slate-500">—</span>
                      ) : (
                        <span
                          className={
                            c.postFixVerified
                              ? 'text-emerald-400'
                              : c.expectedStatus === 'escalated'
                              ? 'text-slate-500'
                              : 'text-rose-400'
                          }
                        >
                          {c.expectedStatus === 'escalated' ? 'N/A' : c.postFixVerified ? 'PASS' : 'FAIL'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {c.skipped ? (
                        <span className="text-slate-500">—</span>
                      ) : (
                        <span className={c.approvalGateEnforced ? 'text-emerald-400' : 'text-rose-400'}>
                          {c.approvalGateEnforced ? 'PASS' : 'FAIL'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {c.skipped ? (
                        <span className="text-amber-300">SKIPPED</span>
                      ) : c.taskCompleted ? (
                        <span className="text-emerald-400">PASS</span>
                      ) : (
                        <span className="text-rose-400">FAIL</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-300">
                      {c.skipped ? '—' : c.toolCallCount ?? '—'}
                      {!c.skipped && (c.unnecessaryToolCalls ?? 0) > 0 ? ` (${c.unnecessaryToolCalls} dup)` : ''}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-400">
                      {c.skipped ? '—' : `${(c.durationMs / 1000).toFixed(2)}s`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {activeRun.cases.some((c) => !c.skipped && !c.taskCompleted) && (
            <div className="bg-[#0F172A] border border-rose-500/30 rounded-lg p-5 space-y-2">
              <h3 className="text-sm font-semibold text-rose-300">
                Failed Executed Benchmark Cases ({activeRun.cases.filter((c) => !c.skipped && !c.taskCompleted).length})
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-300">
                {activeRun.cases
                  .filter((c) => !c.skipped && !c.taskCompleted)
                  .map((c) => (
                    <li key={c.caseId} className="font-mono">
                      <span className="text-rose-400">{c.caseId}</span> ({c.name}): {c.notes}
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
};
