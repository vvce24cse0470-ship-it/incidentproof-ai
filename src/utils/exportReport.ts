import { jsPDF } from 'jspdf';
import { ApprovalRequest, InvestigationReport } from '../types';

export function downloadReportJson(report: InvestigationReport, approval?: ApprovalRequest): void {
  const payload = approval ? { ...report, approvalDetails: approval } : report;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `IncidentProof_${report.ticketId}_${report.investigationId}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadReportCsv(report: InvestigationReport): void {
  const esc = (val: unknown) => {
    const s = String(val ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""');
    return `"${s}"`;
  };
  const headers = [
    'Investigation ID',
    'Incident/Ticket ID',
    'Company',
    'Subject',
    'What Happened',
    'Affected Services',
    'Severity',
    'Decision',
    'Confidence',
    'Observed Facts',
    'Inferences',
    'Missing Evidence',
    'Primary Root Cause',
    'Remediation Plan',
    'Dry Run Passed',
    'Post-Remediation Verified',
    'Verification Passed',
    'Evidence Citations',
    'Execution Duration (ms)',
    'Estimated Time Saved (min)',
    'Created At',
  ];
  const row = [
    report.investigationId,
    report.ticketId,
    report.company,
    report.originalSubject,
    report.whatHappened || report.originalIssue,
    (report.affectedServices || []).join('; '),
    report.classification.severity,
    report.escalationDecision.shouldEscalate ? 'escalated' : 'remediation_ready',
    report.confidence,
    (report.observedFacts || report.verifiedFacts || []).join(' | '),
    (report.inferences || []).join(' | '),
    (report.missingEvidence || []).join(' | '),
    report.likelyCause,
    report.remediationPlan?.proposedChange || report.recommendedResolution,
    report.dryRunReport ? String(report.dryRunReport.validationPassed) : 'n/a',
    report.postVerification ? String(report.postVerification.resolved) : 'pending',
    report.verificationResult.passed,
    report.evidenceCitations.join('; '),
    report.executionDurationMs,
    report.estimatedTimeSavedMinutes,
    report.createdAt,
  ];
  const csvContent = `${headers.map(esc).join(',')}\n${row.map(esc).join(',')}\n`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `IncidentProof_${report.ticketId}_${report.investigationId}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadReportPdf(report: InvestigationReport, approval?: ApprovalRequest): void {
  const hasKannada = /[\u0C80-\u0CFF]/.test(
    `${report.whatHappened || ''} ${report.likelyCause} ${report.recommendedResolution} ${report.customerResponseDraft}`
  );
  if (hasKannada && typeof window !== 'undefined') {
    const win = window.open('', '_blank', 'width=860,height=920');
    if (win) {
      const escHtml = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>IncidentProof Report ${escHtml(report.ticketId)}</title>
        <style>body{font-family:system-ui,-apple-system,"Noto Sans Kannada",sans-serif;padding:32px;color:#0f172a;line-height:1.5}
        h1{font-size:20px;margin:0 0 6px}h2{font-size:14px;margin:18px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:4px}
        .meta{font-size:11px;color:#475569;margin-bottom:16px}pre{white-space:pre-wrap;background:#f8fafc;padding:10px;border:1px solid #e2e8f0;font-size:11px}</style>
        </head><body>
        <h1>IncidentProof AI — Incident Report (${escHtml(report.ticketId)})</h1>
        <div class="meta">ID: ${escHtml(report.investigationId)} | Language: ${escHtml(report.language)} | Measured: ${(report.executionDurationMs / 1000).toFixed(2)}s | Illustrative Baseline: ${report.manualBaselineMinutes}m</div>
        <h2>1. Summary & Affected Services</h2>
        <p>${escHtml(report.whatHappened || report.originalSubject)}<br><strong>Services:</strong> ${escHtml((report.affectedServices || []).join(', ') || 'See trace')}</p>
        <h2>2. Root Cause & Remediation</h2>
        <p><strong>Root Cause:</strong> ${escHtml(report.likelyCause)}<br><strong>Resolution:</strong> ${escHtml(report.recommendedResolution)}</p>
        <h2>3. Response Draft</h2>
        <pre>${escHtml(report.customerResponseDraft)}</pre>
        <h2>4. Approval & Verification</h2>
        <p>${escHtml(approval ? `${approval.id} — Status: ${approval.status} (${approval.reviewerName || 'Pending'})` : 'Not queued')}<br>${escHtml(report.postVerification?.summary || 'Pending verification')}</p>
        <script>window.onload=()=>window.print();</script></body></html>`);
      win.document.close();
      return;
    }
  }

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = 46;

  const ensureSpace = (needed: number) => {
    if (y + needed > doc.internal.pageSize.getHeight() - 44) {
      doc.addPage();
      y = 46;
    }
  };

  const addHeading = (text: string) => {
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(text, margin, y);
    y += 15;
  };

  const addBody = (text: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(text || '(none)', maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 13;
    }
    y += 6;
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(11, 17, 32);
  doc.text(`IncidentProof AI — Incident Report (${report.ticketId})`, margin, y);
  y += 17;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Report: ${report.investigationId} | Measured: ${(report.executionDurationMs / 1000).toFixed(2)}s | Manual Baseline: ${report.manualBaselineMinutes}m | Est. Saved: ${report.estimatedTimeSavedMinutes}m | Synthetic Lab: ${report.syntheticData ? 'Yes' : 'No'}`,
    margin,
    y
  );
  y += 20;

  addHeading('1. Executive Summary & Affected Services');
  addBody(
    `What Happened: ${report.whatHappened || report.originalSubject}\n` +
      `Affected Services: ${(report.affectedServices || []).join(', ') || 'See graph'}\n` +
      `Severity: ${report.classification.severity.toUpperCase()} | Confidence: ${Math.round(report.confidence * 100)}% (${report.confidenceBasis || 'Evidence-grounded'})\n` +
      `Outcome: ${report.escalationDecision.shouldEscalate ? `ESCALATED (${report.escalationDecision.targetTeam})` : 'REMEDIATION READY / VERIFIED'}`
  );

  addHeading('2. Verified Root Cause & Competing Hypotheses');
  addBody(
    `Primary Root Cause: ${report.likelyCause}\n` +
      (report.hypotheses || [])
        .map(
          (h, idx) =>
            `H${idx + 1} [${h.isPrimary ? 'PRIMARY' : 'ALT'}, ${Math.round(h.confidence * 100)}%]: ${h.title} | Evidence: ${h.supportingEvidenceIds.join(', ') || 'none'}${h.whyLessLikely ? ` | Why less likely: ${h.whyLessLikely}` : ''}`
        )
        .join('\n')
  );

  addHeading('3. Observed Facts vs Inferences vs Missing Evidence');
  addBody(
    `Observed Facts:\n${(report.observedFacts || report.verifiedFacts || []).map((f) => `- ${f}`).join('\n') || '- None'}\n` +
      `Inferences:\n${(report.inferences || []).map((i) => `- ${i}`).join('\n') || '- None'}\n` +
      `Missing Evidence:\n${(report.missingEvidence || []).map((m) => `- ${m}`).join('\n') || '- None'}`
  );

  addHeading('4. Safe Remediation, Approval & Verification');
  addBody(
    (report.remediationPlan
      ? `Action: ${report.remediationPlan.patch.actionType} on ${report.remediationPlan.patch.targetService}\n` +
        `Change: ${report.remediationPlan.proposedChange}\n` +
        `Expected Impact: ${report.remediationPlan.expectedBenefit}\n` +
        `Potential Risk: ${report.remediationPlan.potentialRisk}\n` +
        `Rollback: ${report.remediationPlan.rollbackStrategy}\n` +
        `Sandbox Dry-Run: ${report.dryRunReport ? report.dryRunReport.summary : 'Not run'}\n`
      : `Recommended Resolution: ${report.recommendedResolution}\n`) +
      `Approval Status: ${approval ? `${approval.status.toUpperCase()} (${approval.id}${approval.reviewerName ? ` by ${approval.reviewerName}` : ''})` : 'Not queued'}\n` +
      `Post-Remediation Live Verification: ${report.postVerification ? report.postVerification.summary : 'Pending human approval'}`
  );

  addHeading('5. Remaining Risks & Tool Audit Trail');
  addBody(
    `Remaining Risks: ${(report.remainingRisks || []).join('; ') || report.uncertaintyNotes || 'None noted'}\n` +
      report.toolExecutionHistory
        .map((t) => `#${t.stepNumber} [${t.tool}.${t.mode}] (${t.status}, ${t.durationMs}ms): ${t.resultSummary}`)
        .join('\n')
  );

  doc.save(`IncidentProof_${report.ticketId}_Report.pdf`);
}
