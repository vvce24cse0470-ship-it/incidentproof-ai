import { ApprovalRequest, InvestigationReport } from '../types';

export function formatQualitativeConfidence(
  confidence: number,
  missingCount = 0
): { band: 'High' | 'Medium' | 'Low' | 'Insufficient Evidence'; detail: string } {
  const c = Number(confidence ?? 0);
  if (missingCount > 0 && c < 0.4) {
    return { band: 'Insufficient Evidence', detail: 'Escalation / more diagnostics required' };
  }
  if (c >= 0.8) {
    return { band: 'High', detail: 'Qualitative heuristic (uncalibrated)' };
  }
  if (c >= 0.55) {
    return { band: 'Medium', detail: 'Qualitative heuristic (uncalibrated)' };
  }
  return { band: 'Low', detail: 'Qualitative heuristic (uncalibrated)' };
}

function redactExportText(raw: string): string {
  return String(raw || '')
    .replace(/sk-or-(?:v1-)?[0-9A-Za-z\-_]{16,}/g, '[REDACTED_OPENROUTER_KEY]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_GOOGLE_KEY]')
    .replace(/(?:sk_live|sk_test|whsec|jwk_live)_[0-9A-Za-z_\-]+/g, '[REDACTED_CREDENTIAL]')
    .replace(/SYNTHETIC_PLACEHOLDER_DO_NOT_USE/g, '[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/(?:api[_-]?key|passcode|password|secret|token)\s*[:=]\s*[^\s,;]+/gi, '[REDACTED_PARAM]');
}

function sanitizeCsvCell(val: unknown): string {
  let s = redactExportText(String(val ?? '')).replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export function downloadReportJson(report: InvestigationReport, approval?: ApprovalRequest): void {
  const payload = approval ? { ...report, approvalDetails: approval } : report;
  const cleanJson = redactExportText(JSON.stringify(payload, null, 2));
  const blob = new Blob([cleanJson], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `IncidentProof_${report.ticketId}_${report.investigationId}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadReportCsv(report: InvestigationReport): void {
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
  const csvContent = `${headers.map(sanitizeCsvCell).join(',')}\n${row.map(sanitizeCsvCell).join(',')}\n`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `IncidentProof_${report.ticketId}_${report.investigationId}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadReportPdf(report: InvestigationReport, approval?: ApprovalRequest): Promise<void> {
  const hasKannada = /[\u0C80-\u0CFF]/.test(
    `${report.whatHappened || ''} ${report.likelyCause} ${report.recommendedResolution} ${report.customerResponseDraft}`
  );
  if (hasKannada) {
    const escHtml = (s: string) =>
      redactExportText(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>IncidentProof Report ${escHtml(report.ticketId)}</title>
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
      </body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IncidentProof_${report.ticketId}_Printable_Report.html`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const { jsPDF } = await import('jspdf');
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
    doc.text(redactExportText(text), margin, y);
    y += 15;
  };

  const addBody = (text: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(redactExportText(text || '(none)'), maxWidth) as string[];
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

  const qConf = formatQualitativeConfidence(report.confidence, report.missingEvidence?.length || 0);
  addHeading('1. Executive Summary & Affected Services');
  addBody(
    `What Happened: ${report.whatHappened || report.originalSubject}\n` +
      `Affected Services: ${(report.affectedServices || []).join(', ') || 'See graph'}\n` +
      `Severity: ${report.classification.severity.toUpperCase()} | Confidence Band: ${qConf.band} (${report.confidenceBasis || qConf.detail})\n` +
      `Outcome: ${report.escalationDecision.shouldEscalate ? `ESCALATED (${report.escalationDecision.targetTeam})` : 'REMEDIATION READY / VERIFIED'}`
  );

  addHeading('2. Verified Root Cause & Competing Hypotheses');
  addBody(
    `Primary Root Cause: ${report.likelyCause}\n` +
      (report.hypotheses || [])
        .map(
          (h, idx) =>
            `H${idx + 1} [${h.isPrimary ? 'PRIMARY' : 'ALT'}, ${h.likelihood.toUpperCase()} likelihood]: ${h.title} | Evidence: ${h.supportingEvidenceIds.join(', ') || 'none'}${h.whyLessLikely ? ` | Why less likely: ${h.whyLessLikely}` : ''}`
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

export function downloadReportMarkdown(report: InvestigationReport, approval?: ApprovalRequest): void {
  const qConf = formatQualitativeConfidence(report.confidence, report.missingEvidence?.length || 0);
  const observed = report.observedFacts?.length ? report.observedFacts : report.verifiedFacts || [];
  const inferences = report.inferences || [];
  const unverified = report.unverifiedHypotheses?.length ? report.unverifiedHypotheses : report.agentHypotheses || [];
  const missing = report.missingEvidence || [];
  const risks = report.remainingRisks || [];

  const lines: string[] = [
    `# IncidentProof AI — Investigation Report (${report.ticketId})`,
    '',
    `- **Investigation ID:** ${report.investigationId}`,
    `- **Incident / Ticket ID:** ${report.ticketId}`,
    `- **Lifecycle Status:** ${report.lifecycleState}`,
    `- **Affected Services:** ${(report.affectedServices || []).join(', ') || report.classification.productArea}`,
    `- **Severity:** ${report.classification.severity.toUpperCase()}`,
    `- **Qualitative Confidence:** ${qConf.band} (${report.confidenceBasis || qConf.detail})`,
    `- **Language:** ${report.language === 'kn' ? 'Kannada (kn)' : 'English (en)'}`,
    `- **Measured Agent Duration:** ${(report.executionDurationMs / 1000).toFixed(2)}s (vs ${report.manualBaselineMinutes}m illustrative baseline)`,
    `- **Environment:** ${report.syntheticData ? 'Controlled Synthetic Incident Lab' : 'Knowledge/Ticket Repository'}`,
    '',
    '## 1. Executive Summary & Root Cause',
    '',
    `**What Happened:** ${report.whatHappened || report.originalSubject}`,
    '',
    `**Primary Root Cause:** ${report.likelyCause}`,
    '',
    `**Recommended Remediation:** ${report.recommendedResolution}`,
    '',
  ];

  if (report.hypotheses && report.hypotheses.length > 0) {
    lines.push('## 2. Competing Root-Cause Hypotheses', '');
    report.hypotheses.forEach((h, idx) => {
      lines.push(
        `- **H${idx + 1} [${h.isPrimary ? 'PRIMARY' : 'ALTERNATIVE'} · ${h.likelihood.toUpperCase()}]:** ${h.title}`,
        `  - Basis: ${h.confidenceBasis}`,
        `  - Supporting Evidence: ${h.supportingEvidenceIds.join(', ') || 'None'}`,
        ...(h.contradictingEvidenceIds.length > 0
          ? [`  - Contradicting Evidence: ${h.contradictingEvidenceIds.join(', ')}`]
          : []),
        ...(h.whyLessLikely ? [`  - Why Less Likely: ${h.whyLessLikely}`] : [])
      );
    });
    lines.push('');
  }

  lines.push('## 3. Evidence Discipline (Observed vs. Inference vs. Missing)', '');
  lines.push('### Observed Facts');
  lines.push(...(observed.length ? observed.map((f) => `- ${f}`) : ['- None']));
  lines.push('', '### Inferences');
  lines.push(...(inferences.length ? inferences.map((i) => `- ${i}`) : ['- None']));
  lines.push('', '### Unverified Hypotheses');
  lines.push(...(unverified.length ? unverified.map((u) => `- ${u}`) : ['- None']));
  lines.push('', '### Missing Evidence & Remaining Risks');
  lines.push(...(missing.length ? missing.map((m) => `- Missing: ${m}`) : []));
  lines.push(...(risks.length ? risks.map((r) => `- Risk: ${r}`) : []));
  if (missing.length === 0 && risks.length === 0) {
    lines.push(`- ${report.uncertaintyNotes || 'None noted'}`);
  }
  lines.push('');

  if (report.contradictions && report.contradictions.length > 0) {
    lines.push('## 4. Detected Telemetry Contradictions', '');
    for (const c of report.contradictions) {
      lines.push(
        `- **${c.id} (${c.topic}) [${c.resolutionStatus.toUpperCase()}]:** ${c.observationA} vs. ${c.observationB} — ${c.detail}`
      );
    }
    lines.push('');
  }

  lines.push('## 5. Chronological Observation & Tool Execution Timeline', '');
  if (report.toolExecutionHistory.length === 0) {
    lines.push('- No external tool executions recorded.');
  } else {
    lines.push('| Step | Tool | Status | Duration | Rationale | Result |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const tr of report.toolExecutionHistory) {
      const cleanWhy = (tr.reason || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      const cleanRes = (tr.resultSummary || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      lines.push(
        `| #${tr.stepNumber} | \`${tr.tool}.${tr.mode}\` | ${tr.status.toUpperCase()} | ${tr.durationMs}ms | ${cleanWhy} | ${cleanRes} |`
      );
    }
  }
  lines.push('');

  lines.push('## 6. Remediation Plan, Approval Gate & Verification', '');
  if (report.remediationPlan) {
    const rp = report.remediationPlan;
    lines.push(
      `- **Action:** \`${rp.patch.actionType}\` on \`${rp.patch.targetService}\``,
      `- **Proposed Change:** ${rp.proposedChange}`,
      `- **Expected Benefit:** ${rp.expectedBenefit}`,
      `- **Potential Risk:** ${rp.potentialRisk}`,
      `- **Human Approval Required:** ${rp.requiresHumanApproval ? 'Yes (explicit reviewer gate)' : 'No'}`,
      `- **Rollback Strategy:** ${rp.rollbackStrategy}`,
      `- **Preconditions:** ${rp.preconditions.length ? rp.preconditions.join('; ') : 'None'}`,
      `- **Verification Steps:** ${rp.verificationSteps.length ? rp.verificationSteps.join('; ') : 'Live HTTP probe'}`
    );
  } else {
    lines.push('- No automated infrastructure patch queued.');
  }
  if (report.dryRunReport) {
    lines.push(
      `- **Sandbox Dry-Run (${report.dryRunReport.dryRunId}):** ${
        report.dryRunReport.validationPassed ? 'PASSED' : 'FAILED'
      } — ${report.dryRunReport.summary}`
    );
  }
  lines.push(
    `- **Approval Status:** ${
      approval
        ? `${approval.status.toUpperCase()} (${approval.id}${approval.reviewerName ? ` by ${approval.reviewerName}` : ''})`
        : 'Not queued'
    }`,
    `- **Post-Remediation Verification:** ${report.postVerification ? report.postVerification.summary : 'Pending human approval'}`
  );
  lines.push('');

  lines.push('## 7. Incident Summary / Response Draft', '', report.customerResponseDraft || '(none)', '');

  const cleanMarkdown = redactExportText(lines.join('\n'));
  const blob = new Blob([cleanMarkdown], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `IncidentProof_${report.ticketId}_${report.investigationId}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

