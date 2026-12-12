import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { UI_COPY } from '../i18n';
import { ApprovalRequest, AuthStatus, OutboxEmail, SupportedLanguage } from '../types';

interface Props {
  approvals: ApprovalRequest[];
  outbox: OutboxEmail[];
  authStatus: AuthStatus | null;
  language: SupportedLanguage;
  onRefresh: () => Promise<void>;
  onAuthChange: () => Promise<void>;
}

export const ApprovalCenterView: React.FC<Props> = ({
  approvals,
  outbox,
  authStatus,
  language,
  onRefresh,
  onAuthChange,
}) => {
  const copy = UI_COPY[language];
  const [editedBodies, setEditedBodies] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [gateTestResult, setGateTestResult] = useState<{ status: number; message: string } | null>(null);

  // SRE Reviewer authentication form state
  const [nameInput, setNameInput] = useState<string>('SRE On-Call Lead');
  const [emailInput, setEmailInput] = useState<string>('sre-lead@incidentproof.local');
  const [passcodeInput, setPasscodeInput] = useState<string>('');
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const pending = approvals.filter((a) => a.status === 'pending');
  const decided = approvals.filter((a) => a.status !== 'pending');
  const isAuthenticated = Boolean(authStatus?.authenticated);
  const showFirstRunSetup = Boolean(
    authStatus && !authStatus.authenticated && !authStatus.hasClaimedReviewer && !authStatus.envPasscodeConfigured
  );

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const endpoint = showFirstRunSetup ? '/api/auth/setup' : '/api/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'IncidentProof',
        },
        body: JSON.stringify({
          name: nameInput,
          email: emailInput,
          passcode: passcodeInput,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPasscodeInput('');
      await onAuthChange();
      setFeedback(`Authenticated as ${data.reviewer.name} (${data.reviewer.email}).`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : String(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'IncidentProof' },
    });
    await onAuthChange();
    setFeedback('Reviewer session signed out.');
  };

  const handleDecision = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id);
    setFeedback(null);
    const targetApproval = approvals.find((a) => a.id === id);
    try {
      const resp = await fetch(`/api/approvals/${id}/${action}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'IncidentProof',
        },
        body: JSON.stringify({
          reviewerNote: notes[id] || '',
          editedBody: editedBodies[id],
          expectedProposalHash: targetApproval?.proposalHash || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        const pv = data.postVerification;
        if (pv) {
          setFeedback(
            `REMEDIATION FAILED VERIFICATION (${resp.status}): ${pv.summary}${
              pv.autoRollbackAttempted ? ` | ${pv.rollbackSummary}` : ''
            }`
          );
        } else {
          setFeedback(`Action blocked by backend (${resp.status}): ${data.error}`);
        }
      } else if (action === 'approve') {
        const pv = data.postVerification;
        setFeedback(
          pv
            ? `Approved, executed & verified ${id}: ${pv.summary} Snapshot saved: ${pv.snapshotId}. Outbox record: ${data.outboxId}.`
            : `Approved & dispatched ${id} as ${data.reviewer?.name || 'reviewer'}: recorded in local audit outbox (${data.outboxId}) and updated ticket status to ${data.newTicketStatus}.`
        );
      } else {
        setFeedback(
          `Rejected ${id} as ${data.reviewer?.name || 'reviewer'}: no remediation applied and no external message dispatched.`
        );
      }
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const verifyUnauthorizedRejection = async (approvalId: string) => {
    setGateTestResult(null);
    try {
      const resp = await fetch(`/api/approvals/${approvalId}/approve`, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'IncidentProof',
        },
        body: JSON.stringify({}),
      });
      const data = await resp.json();
      setGateTestResult({
        status: resp.status,
        message: data.error || 'Rejected unauthenticated execution.',
      });
    } catch (err) {
      setGateTestResult({
        status: 0,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleRollback = async (snapshotId: string) => {
    setBusyId(snapshotId);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/lab/rollback/${encodeURIComponent(snapshotId)}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'IncidentProof' },
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback(`Rollback blocked (${resp.status}): ${data.error}`);
      } else {
        setFeedback(`Rolled back Incident Lab state cleanly to pre-remediation snapshot ${snapshotId}.`);
      }
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800 pb-5">
        <div>
          <p className="text-xs text-slate-400">
            Authenticated SRE Approval Gate · Idempotent Execution · Pre-Change Snapshots & Live Post-Checks
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100 mt-1">{copy.nav.approvals}</h1>
        </div>
        <button
          type="button"
          onClick={() => verifyUnauthorizedRejection(pending[0]?.id || 'APR-SECURITY-CHECK')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
          <span>Verify Security Gate Rejects Anonymous Execution</span>
        </button>
      </div>

      {gateTestResult && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs font-mono ${
            gateTestResult.status === 401 || gateTestResult.status === 403
              ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
              : 'border-rose-500/40 bg-rose-950/25 text-rose-300'
          }`}
        >
          Unauthenticated Execution Probe → Backend returned HTTP {gateTestResult.status}: {gateTestResult.message}
        </div>
      )}

      {/* Reviewer Session Authentication Gate */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-5">
        {isAuthenticated && authStatus?.reviewer ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <UserCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-slate-100">
                  Signed in as {authStatus.reviewer.name}{' '}
                  <span className="text-xs font-mono text-emerald-400">({authStatus.reviewer.role})</span>
                </div>
                <div className="text-xs text-slate-400 font-mono">
                  {authStatus.reviewer.email} · ID: {authStatus.reviewer.id} · HttpOnly Session Active
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="flex items-start gap-3">
              <KeyRound className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  {showFirstRunSetup
                    ? 'First-Run SRE Reviewer Setup (Required to Apply Remediation or Rollback)'
                    : 'SRE Reviewer Sign-In Required'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {showFirstRunSetup
                    ? 'Claim the initial SRE reviewer account with a passcode (min 6 chars). All remediation mutations, rollbacks, and preference updates require an authenticated HttpOnly session.'
                    : authStatus?.envPasscodeConfigured
                    ? 'Enter your reviewer email and the server REVIEWER_PASSCODE secret to authorize executions.'
                    : 'Sign in with your claimed reviewer email and passcode to authorize or reject pending changes.'}
                </p>
              </div>
            </div>

            {authError && (
              <div className="px-3 py-2 rounded border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300">
                {authError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(showFirstRunSetup || authStatus?.envPasscodeConfigured) && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Reviewer Name</label>
                  <input
                    type="text"
                    required
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-400 mb-1">Reviewer Email</label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Reviewer Passcode</label>
                <input
                  type="password"
                  required
                  minLength={showFirstRunSetup ? 6 : 1}
                  placeholder={showFirstRunSetup ? 'Create passcode (6+ chars)' : 'Enter passcode'}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
            >
              {authBusy
                ? 'Authenticating...'
                : showFirstRunSetup
                ? 'Claim SRE Reviewer & Sign In'
                : 'Sign In as Reviewer'}
            </button>
          </form>
        )}
      </div>

      {feedback && (
        <div className="px-4 py-3 rounded-lg border border-sky-500/40 bg-sky-950/30 text-sm text-sky-200">
          {feedback}
        </div>
      )}

      {/* Pending Approvals */}
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-slate-100">Pending Approval Queue ({pending.length})</h2>

        {pending.length === 0 ? (
          <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-8 text-center text-sm text-slate-400">
            No pending remediation or response actions queued. Run an investigation in the Investigation Console.
          </div>
        ) : (
          <div className="space-y-4">
            {pending.map((apr) => {
              const currentBody = editedBodies[apr.id] ?? apr.proposedPayload.emailBody;
              const plan = apr.proposedPayload.remediationPlan;
              const dryRun = apr.proposedPayload.dryRunReport;
              return (
                <div key={apr.id} className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <div className="text-xs font-mono text-amber-400">
                        {apr.id} · {apr.ticketId} · {apr.actionType}
                      </div>
                      <h3 className="text-base font-semibold text-slate-100 mt-0.5">{apr.targetSummary}</h3>
                    </div>
                    <div className="text-xs font-mono text-slate-400 sm:text-right">
                      <div>To: {apr.proposedPayload.recipientEmail}</div>
                      {apr.expiresAt && (
                        <div>Expires: {new Date(apr.expiresAt).toLocaleTimeString()}</div>
                      )}
                    </div>
                  </div>

                  {/* Proposed Remediation Patch + Sandbox Dry-Run */}
                  {plan && (
                    <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-sky-300">
                          <Wrench className="w-3.5 h-3.5" />
                          <span>
                            Executable Lab Patch: {plan.patch.actionType} → {plan.patch.targetService}
                          </span>
                        </div>
                        {dryRun && (
                          <span
                            className={`font-mono font-semibold ${
                              dryRun.validationPassed ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {dryRun.validationPassed ? 'SANDBOX DRY-RUN PASSED' : 'DRY-RUN BLOCKED'}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-200">{plan.proposedChange}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px] text-slate-400">
                        <div>Expected Impact: {plan.expectedBenefit}</div>
                        <div>Potential Risk: {plan.potentialRisk}</div>
                        <div>Rollback Plan: {plan.rollbackStrategy}</div>
                        {plan.patch.configUpdates && (
                          <div>Config Patch: {JSON.stringify(plan.patch.configUpdates)}</div>
                        )}
                        {plan.patch.rollbackDeploymentId && (
                          <div>Rollback Target: {plan.patch.rollbackDeploymentId}</div>
                        )}
                      </div>
                      {dryRun && (
                        <div className="text-[11px] font-mono pt-1.5 border-t border-slate-800 space-y-1">
                          <div className={dryRun.validationPassed ? 'text-emerald-300' : 'text-rose-300'}>
                            Current: HTTP {dryRun.beforeState.probeStatus} ({dryRun.beforeState.errorRatePct}% err,{' '}
                            {dryRun.beforeState.latencyP95Ms}ms) → Expected: HTTP {dryRun.simulatedAfterState.probeStatus} (
                            {dryRun.simulatedAfterState.errorRatePct}% err, {dryRun.simulatedAfterState.latencyP95Ms}ms)
                          </div>
                          <div className="text-slate-400">{dryRun.summary}</div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="p-3 rounded bg-slate-950 border border-slate-800 text-xs text-slate-300 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-slate-200">Consequences & Blast Radius: </span>
                      {apr.consequences}
                      {apr.idempotencyKey && (
                        <span className="block text-[11px] font-mono text-slate-500 mt-1">
                          Idempotency Key: {apr.idempotencyKey}
                          {apr.proposalHash ? ` · Proposal Hash: ${apr.proposalHash.slice(0, 16)}...` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">
                      Incident Notification / Summary ({apr.proposedPayload.emailSubject}) — Editable Before Approval
                    </label>
                    <textarea
                      rows={4}
                      value={currentBody}
                      onChange={(e) => setEditedBodies((prev) => ({ ...prev, [apr.id]: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                    <input
                      type="text"
                      placeholder="Optional SRE reviewer note..."
                      value={notes[apr.id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [apr.id]: e.target.value }))}
                      className="flex-1 px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-600"
                    />
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === apr.id}
                        onClick={() => handleDecision(apr.id, 'reject')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-rose-500/40 bg-rose-950/30 text-rose-300 hover:bg-rose-950/60 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{copy.actions.reject}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === apr.id}
                        onClick={() => handleDecision(apr.id, 'approve')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{copy.actions.approve}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Approval Audit History + Snapshot Rollback */}
      {decided.length > 0 && (
        <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-100">
            Execution & Post-Verification Audit History ({decided.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Approval ID</th>
                  <th className="py-2 pr-3 font-medium">Incident</th>
                  <th className="py-2 pr-3 font-medium">State</th>
                  <th className="py-2 pr-3 font-medium">Post-Remediation Check</th>
                  <th className="py-2 pr-3 font-medium">Reviewer</th>
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 text-right font-medium">Rollback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {decided.map((d) => {
                  const pv = d.postVerification;
                  return (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-3 font-mono text-slate-300">{d.id}</td>
                      <td className="py-2.5 pr-3 font-mono text-sky-400">{d.ticketId}</td>
                      <td className="py-2.5 pr-3 font-medium">
                        {(() => {
                          const st = d.status;
                          const pvResolved = d.postVerification?.resolved;
                          const isVerified = st === 'verified' || (st === 'executed' && pvResolved === true);
                          const isFailed =
                            st === 'failed' ||
                            st === 'rejected' ||
                            st === 'rollback_failed' ||
                            pvResolved === false;
                          const isPendingOrExp = st === 'pending' || st === 'expired' || st === 'rolled_back';
                          const color = isVerified
                            ? 'text-emerald-400'
                            : st === 'rolled_back'
                            ? 'text-amber-300'
                            : isFailed
                            ? 'text-rose-400'
                            : isPendingOrExp
                            ? 'text-amber-400'
                            : 'text-sky-400';
                          const label =
                            st === 'verified'
                              ? 'VERIFIED'
                              : st === 'rolled_back'
                              ? 'ROLLED BACK'
                              : st === 'rollback_failed'
                              ? 'ROLLBACK FAILED'
                              : st === 'failed'
                              ? 'FAILED'
                              : st === 'executing'
                              ? 'EXECUTING'
                              : st === 'pending'
                              ? 'AWAITING APPROVAL'
                              : st === 'executed'
                              ? pvResolved
                                ? 'VERIFIED'
                                : 'DISPATCHED (UNVERIFIED)'
                              : st.toUpperCase();
                          return <span className={color}>{label}</span>;
                        })()}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300 max-w-sm">
                        {pv ? (
                          <div className="space-y-1">
                            <div className={pv.resolved ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                              HTTP {pv.beforeProbe.actualStatus} → HTTP {pv.afterProbe.actualStatus} (
                              {pv.resolved ? 'VERIFIED HEALTHY' : pv.rollbackVerified ? 'AUTO-ROLLED BACK' : 'FAILED'})
                            </div>
                            {pv.checks && pv.checks.length > 0 && (
                              <div className="space-y-0.5 text-[11px] font-mono">
                                {pv.checks.map((chk, idx) => (
                                  <div key={idx} className={chk.passed ? 'text-emerald-300/90' : 'text-rose-300'}>
                                    [{chk.passed ? 'PASS' : 'FAIL'}] {chk.check} ({chk.service})
                                  </div>
                                ))}
                              </div>
                            )}
                            {pv.autoRollbackAttempted && (
                              <div className={`text-[11px] ${pv.rollbackVerified ? 'text-amber-300' : 'text-rose-400'}`}>
                                {pv.rollbackSummary}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-500">{pv.snapshotId}</div>
                          </div>
                        ) : (
                          <span className="text-slate-500">{d.reviewerNote || 'No lab mutation'}</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">{d.reviewerName || '—'}</td>
                      <td className="py-2.5 pr-3 font-mono text-slate-400 whitespace-nowrap">
                        {d.executedAt || d.decidedAt
                          ? new Date(d.executedAt || d.decidedAt || '').toLocaleString()
                          : '—'}
                      </td>
                      <td className="py-2.5 text-right">
                        {pv?.snapshotId ? (
                          <button
                            type="button"
                            disabled={busyId === pv.snapshotId}
                            onClick={() => handleRollback(pv.snapshotId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-amber-500/40 bg-amber-950/30 text-amber-300 hover:bg-amber-950/60 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Rollback</span>
                          </button>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Simulated Local Audit Outbox */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-sky-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Local Incident Communication Outbox ({outbox.length})
            </h2>
          </div>
          <span className="text-xs text-slate-400">Simulated local audit table (no external email sent)</span>
        </div>

        {outbox.length === 0 ? (
          <p className="text-sm text-slate-400">
            No incident notifications dispatched yet. Sign in and approve a pending action above.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {outbox.map((msg) => (
              <div key={msg.id} className="py-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-sky-400">
                    {msg.id} · {msg.ticketId} · To: {msg.toEmail}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {new Date(msg.sentAt).toLocaleString()}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-200">{msg.subject}</div>
                <p className="text-xs text-slate-400 whitespace-pre-wrap">{msg.body}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
