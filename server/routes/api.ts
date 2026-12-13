import express, { Request, Response } from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import {
  buildEvaluationMarkdownReport,
  runAdversarialJudgeSuite,
  runEvaluationSuite,
} from '../agent/evaluator.ts';
import { getProviderStatus, SimulatedLlmFailure } from '../agent/llmProvider.ts';
import { runInvestigationWorkflow } from '../agent/orchestrator.ts';
import { computeProposalHash, sanitizeErrorForClient } from '../agent/safety.ts';
import { SimulatedFailureTarget, updateTicketStatusWithApproval } from '../agent/tools.ts';
import {
  AuthenticatedRequest,
  authenticateReviewer,
  checkAuthRateLimit,
  checkCsrfOrigin,
  claimFirstReviewer,
  clearAuthFailures,
  clearReviewerSession,
  createSessionForReviewer,
  getReviewerFromRequest,
  hasClaimedReviewer,
  isEnvPasscodeConfigured,
  recordAuthFailure,
  requireReviewerAuth,
} from '../auth/reviewerAuth.ts';
import {
  ALLOWED_LAB_SERVICES,
  GEMINI_MODEL,
  getAiProvider,
  getGeminiModel,
  getOpenRouterModel,
  REPO_ROOT,
} from '../config.ts';
import { getDb, logAudit } from '../db/database.ts';
import {
  executeApprovedRemediationInLab,
  FAILURE_SCENARIO_CATALOG,
  getLabLogs,
  getLabSnapshot,
  resetLabToHealthy,
  rollbackLabToSnapshot,
  runLiveLabProbe,
  triggerFailureScenario,
} from '../lab/incidentLab.ts';
import { hybridSearchWithAnalysis, readKbDoc } from '../rag/hybridSearch.ts';
import { parseCsvRows } from '../rag/ingest.ts';
import {
  AdversarialScenarioKey,
  EvaluationMetricBreakdown,
  EvaluationRunResult,
  FailureScenarioId,
  InvestigationReport,
  PostRemediationVerification,
  RemediationDryRunReport,
  RemediationPlan,
  SupportedLanguage,
} from '../types.ts';

export const apiRouter = express.Router();

apiRouter.get('/provider/status', async (req: Request, res: Response) => {
  try {
    const probeRemote = req.query.probe === '1' || req.query.probe === 'true';
    const status = await getProviderStatus({ probeRemote });
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: sanitizeErrorForClient(err) });
  }
});

const heavyRateBuckets = new Map<string, number[]>();

function checkHeavyRateLimit(ip: string, bucket: string, maxRequests = 45, windowMs = 5 * 60 * 1000): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const key = `${ip}:${bucket}`;
  const now = Date.now();
  const recent = (heavyRateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    heavyRateBuckets.set(key, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  heavyRateBuckets.set(key, recent);
  return { allowed: true, retryAfterSec: 0 };
}

const ZIP_EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git', '.venv', '__pycache__', '.aistudio']);
const ZIP_EXCLUDED_FILES = new Set([
  '.env',
  'incidentproof.db',
  'incidentproof.db-shm',
  'incidentproof.db-wal',
  'resolveflow.db',
  'resolveflow.db-shm',
  'resolveflow.db-wal',
  'evaluator.ts.broken-backup',
]);

function isZipExcludedFile(name: string): boolean {
  if (ZIP_EXCLUDED_FILES.has(name) || name === '.DS_Store') return true;
  if (name.startsWith('.env') && name !== '.env.example') return true;
  if (/\.(zip|db|db-shm|db-wal|log|broken-backup)$/i.test(name)) return true;
  return false;
}

function addDirToZip(zip: JSZip, dirAbs: string, relBase: string): void {
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (ZIP_EXCLUDED_DIRS.has(entry.name)) continue;
    const full = path.join(dirAbs, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      addDirToZip(zip, full, rel);
    } else if (entry.isFile()) {
      if (isZipExcludedFile(entry.name)) continue;
      zip.file(rel, fs.readFileSync(full));
    }
  }
}

// Dynamic Project ZIP Export
apiRouter.get('/export-zip', async (_req: Request, res: Response) => {
  try {
    const zip = new JSZip();
    addDirToZip(zip, REPO_ROOT, '');
    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="incidentproof-ai.zip"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch {
    res.status(500).json({ error: 'Failed to generate project ZIP archive.' });
  }
});

// Controlled Incident Lab Endpoints
apiRouter.all('/lab/probe/:service', (req: Request, res: Response) => {
  const service = String(req.params.service || '').trim();
  if (!(ALLOWED_LAB_SERVICES as readonly string[]).includes(service)) {
    res.status(404).json({ error: `Unknown lab service '${service}'.` });
    return;
  }
  const probe = runLiveLabProbe(service);
  res.status(probe.actualStatus).json({
    synthetic: true,
    probe,
  });
});

apiRouter.get('/lab/state', (_req: Request, res: Response) => {
  const snapshot = getLabSnapshot();
  const logs = getLabLogs({ limit: 50 });
  res.json({
    snapshot,
    catalog: FAILURE_SCENARIO_CATALOG,
    logs,
  });
});

apiRouter.post('/lab/trigger', (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const { scenarioId, injectMaliciousLog, createTicket } = (req.body || {}) as {
    scenarioId?: FailureScenarioId;
    injectMaliciousLog?: boolean;
    createTicket?: boolean;
  };
  const valid = FAILURE_SCENARIO_CATALOG.some((s) => s.id === scenarioId);
  if (!scenarioId || !valid) {
    res.status(400).json({ error: 'Valid failure scenarioId is required.' });
    return;
  }
  const result = triggerFailureScenario(scenarioId, createTicket !== false, Boolean(injectMaliciousLog));
  res.json({
    ok: true,
    ...result,
    logs: getLabLogs({ limit: 50 }),
  });
});

apiRouter.post('/lab/reset', (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const snapshot = resetLabToHealthy(true);
  res.json({
    ok: true,
    snapshot,
    logs: getLabLogs({ limit: 50 }),
  });
});

apiRouter.post('/lab/rollback/:snapshotId', requireReviewerAuth, (req: AuthenticatedRequest, res: Response) => {
  const reviewer = req.reviewer!;
  const snapshotId = String(req.params.snapshotId || '').trim();
  const targetService =
    typeof req.body?.targetService === 'string'
      ? req.body.targetService.trim()
      : typeof req.query.targetService === 'string'
      ? req.query.targetService.trim()
      : undefined;
  const result = rollbackLabToSnapshot(snapshotId, reviewer.email, targetService);
  if (!result.ok) {
    const status = result.error?.toLowerCase().includes('not found') ? 404 : 422;
    res.status(status).json({ error: result.error || 'Snapshot rollback failed.', verified: false });
    return;
  }
  res.json({
    ok: true,
    verified: result.verified ?? true,
    probe: result.probe,
    snapshotId,
    snapshot: getLabSnapshot(),
    logs: getLabLogs({ limit: 50 }),
  });
});

// Reviewer Authentication & Session Routes
apiRouter.get('/auth/status', (req: Request, res: Response) => {
  const reviewer = getReviewerFromRequest(req);
  res.json({
    envPasscodeConfigured: isEnvPasscodeConfigured(),
    hasClaimedReviewer: hasClaimedReviewer(),
    authenticated: Boolean(reviewer),
    reviewer,
  });
});

apiRouter.post('/auth/setup', (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const clientKey = req.ip || 'local';
  const limit = checkAuthRateLimit(clientKey);
  if (!limit.allowed) {
    res.status(429).json({ error: `Too many authentication attempts. Retry in ${limit.retryAfterSec}s.` });
    return;
  }
  const { name, email, passcode } = (req.body || {}) as { name?: string; email?: string; passcode?: string };
  const result = claimFirstReviewer({
    name: String(name || ''),
    email: String(email || ''),
    passcode: String(passcode || ''),
  });
  if (!result.ok || !result.reviewer) {
    recordAuthFailure(clientKey);
    res.status(400).json({ error: result.error || 'Unable to register first reviewer.' });
    return;
  }
  clearAuthFailures(clientKey);
  createSessionForReviewer(result.reviewer.id, req, res);
  res.json({ ok: true, reviewer: result.reviewer });
});

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const clientKey = req.ip || 'local';
  const limit = checkAuthRateLimit(clientKey);
  if (!limit.allowed) {
    res.status(429).json({ error: `Too many failed login attempts. Retry in ${limit.retryAfterSec}s.` });
    return;
  }
  const { email, passcode, name } = (req.body || {}) as { email?: string; passcode?: string; name?: string };
  const result = authenticateReviewer({
    email: String(email || ''),
    passcode: String(passcode || ''),
    name: name ? String(name) : undefined,
  });
  if (!result.ok || !result.reviewer) {
    recordAuthFailure(clientKey);
    res.status(401).json({ error: result.error || 'Invalid credentials.' });
    return;
  }
  clearAuthFailures(clientKey);
  createSessionForReviewer(result.reviewer.id, req, res);
  res.json({ ok: true, reviewer: result.reviewer });
});

apiRouter.post('/auth/logout', (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  clearReviewerSession(req, res);
  res.json({ ok: true });
});

// Dashboard Overview & Metrics
apiRouter.get('/dashboard', (_req: Request, res: Response) => {
  const db = getDb();
  const ticketStats = db
    .prepare(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved,
        SUM(CASE WHEN status IN ('pending_approval', 'escalated') THEN 1 ELSE 0 END) as reviewRequired
      FROM tickets`
    )
    .get() as { total: number; resolved: number; reviewRequired: number };

  const invRows = db
    .prepare(
      'SELECT id, ticket_id, status, decision_json, execution_ms, manual_baseline_min, created_at FROM investigations ORDER BY created_at DESC'
    )
    .all() as Array<{
    id: string;
    ticket_id: string;
    status: string;
    decision_json: string;
    execution_ms: number;
    manual_baseline_min: number;
    created_at: string;
  }>;

  const uniqueInvestigated = new Set(invRows.map((r) => r.ticket_id)).size;
  const avgMs = invRows.length > 0 ? Math.round(invRows.reduce((s, r) => s + r.execution_ms, 0) / invRows.length) : 0;
  const totalSavedMin = invRows.reduce((s, r) => s + Math.max(0, r.manual_baseline_min - r.execution_ms / 60000), 0);

  const confBuckets = { high: 0, medium: 0, low: 0 };
  for (const r of invRows) {
    const d = JSON.parse(r.decision_json || '{}') as { confidence?: number };
    const c = Number(d.confidence ?? 0);
    if (c >= 0.8) confBuckets.high++;
    else if (c >= 0.6) confBuckets.medium++;
    else confBuckets.low++;
  }

  const pendingApprovals = (
    db.prepare("SELECT COUNT(*) as cnt FROM approvals WHERE status = 'pending'").get() as { cnt: number }
  ).cnt;

  const recentAudit = db
    .prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 20')
    .all() as Array<Record<string, unknown>>;

  const baselineRow = db.prepare("SELECT value FROM user_preferences WHERE key = 'manual_baseline_minutes'").get() as
    | { value: string }
    | undefined;

  res.json({
    metrics: {
      totalTickets: ticketStats.total || 0,
      ticketsInvestigated: uniqueInvestigated,
      totalInvestigationsRun: invRows.length,
      ticketsResolved: ticketStats.resolved || 0,
      humanReviewRequired: (ticketStats.reviewRequired || 0) + pendingApprovals,
      pendingApprovals,
      avgInvestigationMs: avgMs,
      estimatedTimeSavedMinutes: Math.round(totalSavedMin * 10) / 10,
      manualBaselineMinutes: Number(baselineRow?.value || 28),
    },
    confidenceDistribution: confBuckets,
    recentActivity: recentAudit.map((a) => ({
      id: a.id,
      timestamp: a.timestamp,
      actor: a.actor,
      action: a.action,
      targetId: a.target_id,
      details: JSON.parse(String(a.details_json || '{}')),
    })),
  });
});

// Audit Log Explorer
apiRouter.get('/audit', (req: Request, res: Response) => {
  const db = getDb();
  const limitRaw = Number(req.query.limit || '100');
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(250, Math.floor(limitRaw))) : 100;
  const action = String(req.query.action || '').trim();
  const target = String(req.query.target || '').trim();

  let sql = 'SELECT * FROM audit_log WHERE 1=1';
  const params: Array<string | number> = [];
  if (action && action !== 'all') {
    sql += ' AND action = ?';
    params.push(action);
  }
  if (target) {
    sql += ' AND LOWER(target_id) LIKE ?';
    params.push(`%${target.toLowerCase()}%`);
  }
  sql += ' ORDER BY id DESC LIMIT ?';
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json({
    events: rows.map((a) => ({
      id: a.id,
      timestamp: a.timestamp,
      actor: a.actor,
      action: a.action,
      targetId: a.target_id,
      details: JSON.parse(String(a.details_json || '{}')),
    })),
  });
});

// Tickets / Incident Records CRUD & CSV Upload
apiRouter.get('/tickets', (req: Request, res: Response) => {
  const db = getDb();
  const company = String(req.query.company || '').trim();
  const status = String(req.query.status || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let sql = 'SELECT * FROM tickets WHERE 1=1';
  const params: string[] = [];
  if (company && company !== 'all') {
    sql += ' AND company = ?';
    params.push(company);
  }
  if (status && status !== 'all') {
    sql += ' AND status = ?';
    params.push(status);
  }
  sql += " ORDER BY CASE WHEN source = 'lab' THEN 0 WHEN id = 'TKT-1042' THEN 1 ELSE 2 END, row_index DESC LIMIT 250";

  let rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  if (q) {
    rows = rows.filter(
      (r) =>
        String(r.id).toLowerCase().includes(q) ||
        String(r.subject).toLowerCase().includes(q) ||
        String(r.issue).toLowerCase().includes(q) ||
        String(r.error_code).toLowerCase().includes(q)
    );
  }
  res.json({
    tickets: rows.map((r) => ({
      id: r.id,
      rowIndex: r.row_index,
      customerName: r.customer_name,
      customerEmail: r.customer_email,
      company: r.company,
      subject: r.subject,
      issue: r.issue,
      errorCode: r.error_code,
      environment: r.environment,
      technicalLogs: r.technical_logs,
      status: r.status,
      priority: r.priority,
      productArea: r.product_area,
      requestType: r.request_type,
      source: r.source,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

apiRouter.post('/tickets/upload-csv', (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const { csvText } = (req.body || {}) as { csvText?: string };
  if (!csvText || typeof csvText !== 'string' || csvText.length > 2_000_000) {
    res.status(400).json({ error: 'Valid csvText string (<= 2MB) is required.' });
    return;
  }
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) {
    res.status(400).json({ error: 'No valid ticket rows found in uploaded CSV.' });
    return;
  }
  const db = getDb();
  const maxRow = db.prepare('SELECT COALESCE(MAX(row_index), 3000) as m FROM tickets').get() as { m: number };
  let nextIdx = Math.max(3001, maxRow.m + 1);
  const now = new Date().toISOString();
  const ins = db.prepare(
    `INSERT INTO tickets (
      id, row_index, customer_name, customer_email, company, subject, issue,
      error_code, environment, technical_logs, status, priority, product_area, request_type, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, 'general', 'product_issue', 'csv_upload', ?, ?)`
  );

  const insertedIds: string[] = [];
  for (const r of rows.slice(0, 100)) {
    const issue = r.Issue || r.issue || '';
    const subject = r.Subject || r.subject || 'Uploaded Incident/Ticket';
    if (!issue.trim() && !subject.trim()) continue;
    const rawId = (r.TicketId || r.ticket_id || r.id || `TKT-${nextIdx}`).trim().slice(0, 32);
    const id = /^[A-Z0-9_-]+$/i.test(rawId) ? rawId.toUpperCase() : `TKT-${nextIdx}`;
    const company = (r.Company || r.company || 'PlatformSRE').slice(0, 40);
    const email = (r.Email || r.email || `user.${nextIdx}@example-upload.com`).slice(0, 120);
    const errCode = (r.ErrorCode || r.error_code || '').slice(0, 48);
    const priority = (r.Priority || r.priority || 'medium').toLowerCase();
    try {
      ins.run(
        id,
        nextIdx,
        (r.CustomerName || `Operator ${nextIdx}`).slice(0, 80),
        email,
        company,
        subject.slice(0, 200),
        issue.slice(0, 4000),
        errCode,
        'CSV Upload',
        errCode ? `[UPLOAD] Error code reported: ${errCode}` : '',
        ['critical', 'high', 'medium', 'low'].includes(priority) ? priority : 'medium',
        now,
        now
      );
      insertedIds.push(id);
      nextIdx++;
    } catch {
      // Skip duplicate IDs
    }
  }
  logAudit('user', 'csv_tickets_uploaded', 'tickets', { count: insertedIds.length });
  res.json({ imported: insertedIds.length, ticketIds: insertedIds });
});

// Live SSE Agent Investigation Endpoint
apiRouter.post('/agent/investigate-stream', async (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const rate = checkHeavyRateLimit(req.ip || 'local', 'investigate', 45);
  if (!rate.allowed) {
    res.status(429).json({ error: `Rate limit reached for investigations. Retry in ${rate.retryAfterSec}s.` });
    return;
  }
  const { userRequest, ticketId, language, allowWebSearch, simulateFailure, simulateGeminiFailure, simulateModelFailure } = (req.body || {}) as {
    userRequest?: string;
    ticketId?: string;
    language?: SupportedLanguage;
    allowWebSearch?: boolean;
    simulateFailure?: SimulatedFailureTarget;
    simulateGeminiFailure?: SimulatedLlmFailure;
    simulateModelFailure?: SimulatedLlmFailure;
  };

  if (!userRequest || typeof userRequest !== 'string' || !userRequest.trim() || userRequest.length > 4000) {
    res.status(400).json({ error: 'Valid userRequest (1..4000 chars) is required.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (type: string, data: unknown) => {
    res.write(`data: ${JSON.stringify({ type, data })}\n\n`);
  };

  try {
    const result = await runInvestigationWorkflow({
      userRequest: userRequest.trim(),
      ticketId: ticketId ? String(ticketId).trim() : undefined,
      language: language === 'kn' ? 'kn' : language === 'en' ? 'en' : undefined,
      allowWebSearch: Boolean(allowWebSearch),
      simulateFailure,
      simulateGeminiFailure: simulateModelFailure || simulateGeminiFailure,
      onEvent: (ev) => sendEvent(ev.type, ev.data),
    });
    sendEvent('done', result);
    res.end();
  } catch (err) {
    const message = sanitizeErrorForClient(err);
    sendEvent('error', { message });
    res.end();
  }
});

// Investigations & Reports
apiRouter.get('/investigations', (_req: Request, res: Response) => {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT id, ticket_id, user_request, language, report_json, status, execution_ms, created_at FROM investigations ORDER BY created_at DESC LIMIT 50'
    )
    .all() as Array<{ report_json: string }>;
  res.json({ investigations: rows.map((r) => JSON.parse(r.report_json)) });
});

// Backend-Enforced Approval Center + Controlled Remediation Execution
apiRouter.get('/approvals', (_req: Request, res: Response) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM approvals ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
  const outbox = db.prepare('SELECT * FROM outbox_emails ORDER BY sent_at DESC').all() as Array<Record<string, unknown>>;
  res.json({
    approvals: rows.map((r) => ({
      id: r.id,
      investigationId: r.investigation_id,
      ticketId: r.ticket_id,
      actionType: r.action_type,
      targetSummary: r.target_summary,
      proposedPayload: JSON.parse(String(r.proposed_payload_json || '{}')),
      consequences: r.consequences,
      status: r.status,
      idempotencyKey: r.idempotency_key || '',
      proposalHash: r.proposal_hash || '',
      expiresAt: r.expires_at || '',
      reviewerId: r.reviewer_id || null,
      reviewerName: r.reviewer_name || null,
      reviewerNote: r.reviewer_note,
      postVerification: r.post_verification_json ? JSON.parse(String(r.post_verification_json)) : null,
      createdAt: r.created_at,
      decidedAt: r.decided_at,
      executedAt: r.executed_at || null,
    })),
    outbox: outbox.map((o) => ({
      id: o.id,
      approvalId: o.approval_id,
      ticketId: o.ticket_id,
      toEmail: o.to_email,
      subject: o.subject,
      body: o.body,
      language: o.language,
      sentAt: o.sent_at,
    })),
  });
});

apiRouter.post('/approvals/:id/approve', requireReviewerAuth, (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const reviewer = req.reviewer!;
  const { reviewerNote, editedBody, expectedProposalHash } = (req.body || {}) as {
    reviewerNote?: string;
    editedBody?: string;
    expectedProposalHash?: string;
  };
  const db = getDb();
  const row = db.prepare('SELECT * FROM approvals WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  const now = new Date().toISOString();

  // Check expiration
  if (row.expires_at && String(row.expires_at) <= now && row.status === 'pending') {
    db.prepare(`UPDATE approvals SET status = 'expired' WHERE id = ?`).run(id);
    logAudit(reviewer.email, 'approval_expired_rejected', id, { expiresAt: row.expires_at });
    res.status(410).json({ error: `Approval ${id} expired at ${row.expires_at}. Re-run investigation to generate a fresh dry-run.` });
    return;
  }

  // Enforce idempotency / single-execution guard
  if (row.status !== 'pending') {
    res.status(409).json({ error: `Duplicate action blocked (idempotency): approval ${id} is already '${row.status}'.` });
    return;
  }

  const payload = JSON.parse(String(row.proposed_payload_json || '{}')) as {
    recipientEmail: string;
    emailSubject: string;
    emailBody: string;
    newTicketStatus: 'resolved' | 'escalated';
    language: string;
    remediationPlan?: RemediationPlan;
    dryRunReport?: RemediationDryRunReport;
  };

  // Verify proposal integrity: approval is bound to exact actionType, ticketId, and remediation patch
  const computedHash = computeProposalHash({
    investigationId: String(row.investigation_id),
    ticketId: String(row.ticket_id),
    actionType: String(row.action_type),
    newTicketStatus: payload.newTicketStatus,
    remediationPlan: payload.remediationPlan || null,
  });
  const storedHash = String(row.proposal_hash || '');
  if ((storedHash && storedHash !== computedHash) || (expectedProposalHash && expectedProposalHash !== computedHash)) {
    logAudit(reviewer.email, 'approval_proposal_hash_mismatch', id, {
      storedHash,
      computedHash,
      expectedProposalHash: expectedProposalHash || null,
    });
    res.status(409).json({
      error: 'Proposal integrity check failed: approval does not match the exact remediation proposal hash.',
    });
    return;
  }

  if (
    row.action_type === 'apply_lab_remediation' &&
    (!payload.remediationPlan || payload.remediationPlan.patch.actionType === 'escalate_only')
  ) {
    res.status(400).json({ error: 'Invalid remediation proposal: missing executable patch.' });
    return;
  }
  if (
    row.action_type !== 'apply_lab_remediation' &&
    payload.remediationPlan &&
    payload.remediationPlan.patch.actionType !== 'escalate_only'
  ) {
    res.status(409).json({ error: 'Approval scope mismatch: non-remediation approval cannot mutate lab services.' });
    return;
  }

  const finalBody = editedBody && editedBody.trim() ? editedBody.trim().slice(0, 8000) : payload.emailBody;
  const cleanNote = String(reviewerNote || `Approved by ${reviewer.name}`).slice(0, 500);

  // Step 1: Transition atomically from pending -> executing to prevent concurrent replays
  const claimRes = db
    .prepare(
      `UPDATE approvals SET status = 'executing', reviewer_id = ?, reviewer_name = ?, reviewer_note = ?, decided_at = ? WHERE id = ? AND status = 'pending'`
    )
    .run(reviewer.id, reviewer.name, cleanNote, now, id);
  if (claimRes.changes === 0) {
    res.status(409).json({ error: `Concurrent execution blocked (idempotency): approval ${id} is no longer pending.` });
    return;
  }

  try {
    // Step 2: Execute real Incident Lab remediation ONLY when actionType === 'apply_lab_remediation'
    let postVerification: PostRemediationVerification | null = null;
    let finalTicketStatus = payload.newTicketStatus;
    let finalApprovalStatus: 'verified' | 'failed' | 'rolled_back' | 'rollback_failed' | 'executed' = 'executed';

    if (row.action_type === 'apply_lab_remediation' && payload.remediationPlan) {
      const remRes = executeApprovedRemediationInLab(payload.remediationPlan, reviewer.email);
      postVerification = {
        verifiedAt: new Date().toISOString(),
        executedBy: reviewer.email,
        snapshotId: remRes.snapshotId,
        beforeProbe: remRes.beforeProbe,
        afterProbe: remRes.afterProbe,
        dependentProbes: remRes.dependentProbes,
        checks: remRes.checks,
        newlyIntroducedErrors: remRes.newlyIntroducedErrors,
        afterDbState: remRes.afterDbState,
        resolved: remRes.ok && remRes.resolved,
        summary: remRes.summary,
      };
      if (!remRes.ok || !remRes.resolved) {
        finalTicketStatus = 'escalated';
        // Policy-authorized automatic safe rollback using captured pre-change snapshot
        const rbRes = rollbackLabToSnapshot(
          remRes.snapshotId,
          'auto_rollback_policy',
          payload.remediationPlan.patch.targetService
        );
        postVerification.autoRollbackAttempted = true;
        if (rbRes.ok && rbRes.verified) {
          postVerification.rollbackVerified = true;
          postVerification.rollbackSummary = `Automatic rollback to snapshot ${remRes.snapshotId} verified (restored pre-change config, DB state, and probe HTTP ${rbRes.probe?.actualStatus ?? '?'}).`;
          finalApprovalStatus = 'rolled_back';
        } else {
          postVerification.rollbackVerified = false;
          postVerification.rollbackError = rbRes.error || 'Snapshot restoration check failed.';
          postVerification.rollbackSummary = `Automatic rollback FAILED: ${postVerification.rollbackError}`;
          finalApprovalStatus = 'rollback_failed';
        }
      } else {
        finalTicketStatus = 'resolved';
        finalApprovalStatus = 'verified';
      }
    }

    db.exec('BEGIN IMMEDIATE TRANSACTION');
    try {
      const mutation = updateTicketStatusWithApproval(String(row.ticket_id), finalTicketStatus, id, reviewer);
      if (!mutation.updated) {
        db.exec('ROLLBACK');
        db.prepare(`UPDATE approvals SET status = 'failed', post_verification_json = ? WHERE id = ?`).run(
          postVerification ? JSON.stringify(postVerification) : null,
          id
        );
        logAudit(reviewer.email, 'approval_ticket_mutation_rejected', id, {
          ticketId: row.ticket_id,
          error: mutation.error,
        });
        res.status(403).json({ error: mutation.error });
        return;
      }

      const outboxId = `OUT-${Date.now()}`;
      const verificationBody = postVerification
        ? `${finalBody}\n\n[Post-Remediation Verification]\n${postVerification.summary}${
            postVerification.autoRollbackAttempted ? `\n[Auto-Rollback Status]\n${postVerification.rollbackSummary}` : ''
          }`
        : finalBody;

      db.prepare(
        `INSERT INTO outbox_emails (id, approval_id, ticket_id, to_email, subject, body, language, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        outboxId,
        id,
        String(row.ticket_id),
        payload.recipientEmail || 'oncall-sre@incidentproof.local',
        payload.emailSubject || `Incident Update [${row.ticket_id}]`,
        verificationBody,
        payload.language || 'en',
        now
      );

      const execAt = new Date().toISOString();
      db.prepare(`UPDATE approvals SET status = ?, executed_at = ?, post_verification_json = ? WHERE id = ?`).run(
        finalApprovalStatus,
        execAt,
        postVerification ? JSON.stringify(postVerification) : null,
        id
      );

      const invRow = db.prepare('SELECT report_json FROM investigations WHERE id = ?').get(String(row.investigation_id)) as
        | { report_json: string }
        | undefined;
      if (invRow) {
        const invReport = JSON.parse(invRow.report_json) as InvestigationReport;
        if (postVerification) {
          invReport.postVerification = postVerification;
          invReport.lifecycleState = postVerification.resolved ? 'completed' : 'failed_safely';
        } else {
          invReport.lifecycleState = 'completed';
        }
        db.prepare('UPDATE investigations SET report_json = ? WHERE id = ?').run(
          JSON.stringify(invReport),
          String(row.investigation_id)
        );
      }

      // Strictly ONLY verified resolved outcomes are promoted into reusable memory_store patterns
      if (finalApprovalStatus === 'verified' || (finalApprovalStatus === 'executed' && finalTicketStatus === 'resolved')) {
        const invData = invRow ? (JSON.parse(invRow.report_json) as InvestigationReport) : null;
        const ticketRow = db.prepare('SELECT company, subject, product_area FROM tickets WHERE id = ?').get(String(row.ticket_id)) as
          | { company: string; subject: string; product_area: string }
          | undefined;
        const patternSummary = invData?.likelyCause || ticketRow?.subject || String(row.target_summary);
        const remSummary = payload.remediationPlan
          ? `${payload.remediationPlan.proposedChange} | Verified: ${postVerification?.summary || 'Passed'} | Evidence: ${(invData?.evidenceCitations || []).slice(0, 3).join(', ') || 'Lab telemetry'}`
          : invData?.recommendedResolution || 'Verified resolution';
        db.prepare(`DELETE FROM memory_store WHERE ticket_id = ?`).run(String(row.ticket_id));
        db.prepare(
          `INSERT INTO memory_store (id, memory_type, ticket_id, company, product_area, pattern_summary, resolution_summary, confidence, verified_by_human, created_at)
           VALUES (?, 'resolved_pattern', ?, ?, ?, ?, ?, ?, 1, ?)`
        ).run(
          `MEM-${Date.now()}`,
          String(row.ticket_id),
          ticketRow?.company || 'PlatformSRE',
          ticketRow?.product_area || 'payments',
          patternSummary.slice(0, 240),
          remSummary.slice(0, 420),
          invData?.confidence ?? 0.9,
          execAt
        );
      }

      db.exec('COMMIT');

      const statusStr: string = finalApprovalStatus;
      const auditAction =
        statusStr === 'rolled_back'
          ? 'remediation_failed_and_rolled_back'
          : statusStr === 'rollback_failed'
          ? 'remediation_and_rollback_failed'
          : statusStr === 'failed'
          ? 'remediation_failed_post_check'
          : 'approval_granted_and_executed';

      logAudit(reviewer.email, auditAction, id, {
        ticketId: row.ticket_id,
        outboxId,
        finalApprovalStatus,
        newTicketStatus: finalTicketStatus,
        remediationResolved: postVerification?.resolved ?? null,
        rollbackVerified: postVerification?.rollbackVerified ?? null,
        snapshotId: postVerification?.snapshotId ?? null,
        reviewerId: reviewer.id,
        reviewerName: reviewer.name,
      });

      if (statusStr === 'failed' || statusStr === 'rolled_back' || statusStr === 'rollback_failed') {
        res.status(422).json({
          ok: false,
          error: postVerification?.summary || 'Remediation failed post-change verification.',
          approvalId: id,
          status: finalApprovalStatus,
          outboxId,
          newTicketStatus: finalTicketStatus,
          postVerification,
          reviewer,
        });
        return;
      }

      res.json({
        ok: true,
        approvalId: id,
        status: finalApprovalStatus,
        outboxId,
        newTicketStatus: finalTicketStatus,
        postVerification,
        reviewer,
      });
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }
  } catch (err) {
    db.prepare(`UPDATE approvals SET status = 'failed' WHERE id = ? AND status = 'executing'`).run(id);
    const cleanErr = sanitizeErrorForClient(err);
    logAudit(reviewer.email, 'approval_execution_error', id, { error: cleanErr });
    res.status(500).json({ error: cleanErr });
  }
});

apiRouter.post('/approvals/:id/reject', requireReviewerAuth, (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const reviewer = req.reviewer!;
  const { reviewerNote } = (req.body || {}) as { reviewerNote?: string };
  const db = getDb();
  const row = db.prepare('SELECT * FROM approvals WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  if (row.status !== 'pending') {
    res.status(409).json({ error: `Approval ${id} is already '${row.status}'.` });
    return;
  }
  const now = new Date().toISOString();
  const cleanNote = String(reviewerNote || `Rejected by ${reviewer.name}`).slice(0, 500);
  db.prepare(
    `UPDATE approvals SET status = 'rejected', reviewer_id = ?, reviewer_name = ?, reviewer_note = ?, decided_at = ? WHERE id = ?`
  ).run(reviewer.id, reviewer.name, cleanNote, now, id);
  db.prepare(`UPDATE tickets SET status = 'open', updated_at = ? WHERE id = ?`).run(now, String(row.ticket_id));
  logAudit(reviewer.email, 'approval_rejected', id, {
    ticketId: row.ticket_id,
    reviewerNote: cleanNote,
    reviewerId: reviewer.id,
    reviewerName: reviewer.name,
  });
  res.json({ ok: true, approvalId: id, status: 'rejected', reviewer });
});

// Knowledge Base & SRE Runbooks Search, Read & Indexed Stats
apiRouter.get('/kb', (req: Request, res: Response) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const company = String(req.query.company || '').trim();
  const area = String(req.query.area || '').trim();

  const stats = db
    .prepare(
      `SELECT company, COUNT(DISTINCT path) as docs, COUNT(*) as chunks
       FROM kb_chunks GROUP BY company ORDER BY CASE WHEN company = 'PlatformSRE' THEN 0 ELSE 1 END, company`
    )
    .all() as Array<{ company: string; docs: number; chunks: number }>;

  let hits = [];
  let analysis = undefined;
  if (q) {
    const searchRes = hybridSearchWithAnalysis(q, {
      filters: {
        company: company && company !== 'all' ? company : undefined,
        productArea: area && area !== 'all' ? area : undefined,
      },
      topK: 12,
      deduplicateByPath: true,
    });
    hits = searchRes.hits;
    analysis = searchRes.analysis;
  } else {
    let sql = 'SELECT DISTINCT path, company, product_area, title, source_url, last_updated FROM kb_chunks WHERE 1=1';
    const params: string[] = [];
    if (company && company !== 'all') {
      sql += ' AND company = ?';
      params.push(company);
    }
    if (area && area !== 'all') {
      sql += ' AND product_area = ?';
      params.push(area);
    }
    sql += " ORDER BY CASE WHEN company = 'PlatformSRE' THEN 0 ELSE 1 END, company, title LIMIT 40";
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    hits = rows.map((r) => ({
      chunkId: `${r.path}#0`,
      path: String(r.path),
      company: String(r.company),
      productArea: String(r.product_area),
      title: String(r.title),
      sectionTitle: String(r.title),
      breadcrumbs: [],
      sourceUrl: String(r.source_url || ''),
      snippet: '',
      score: 1,
      charStart: 0,
      charEnd: 0,
    }));
  }

  const invRows = db.prepare('SELECT ticket_id, decision_json FROM investigations').all() as Array<{
    ticket_id: string;
    decision_json: string;
  }>;
  const pathToTickets: Record<string, string[]> = {};
  for (const inv of invRows) {
    const d = JSON.parse(inv.decision_json || '{}') as { citedPaths?: string[] };
    for (const p of d.citedPaths || []) {
      if (!pathToTickets[p]) pathToTickets[p] = [];
      if (!pathToTickets[p].includes(inv.ticket_id)) pathToTickets[p].push(inv.ticket_id);
    }
  }

  res.json({ stats, hits, analysis, pathToTickets });
});

apiRouter.get('/kb/read', (req: Request, res: Response) => {
  const docPath = String(req.query.path || '');
  const result = readKbDoc(docPath, 16000);
  if (result.error) {
    res.status(404).json({ error: result.error });
    return;
  }
  res.json(result);
});

// Session Memory & Preferences
apiRouter.get('/memory', (_req: Request, res: Response) => {
  const db = getDb();
  const entries = db.prepare('SELECT * FROM memory_store ORDER BY created_at DESC LIMIT 60').all() as Array<Record<string, unknown>>;
  const prefsRows = db.prepare('SELECT key, value FROM user_preferences').all() as Array<{ key: string; value: string }>;
  const preferences: Record<string, string> = {};
  for (const p of prefsRows) preferences[p.key] = p.value;

  res.json({
    entries: entries.map((e) => ({
      id: e.id,
      memoryType: e.memory_type,
      ticketId: e.ticket_id,
      company: e.company,
      productArea: e.product_area,
      patternSummary: e.pattern_summary,
      resolutionSummary: e.resolution_summary,
      confidence: e.confidence,
      verifiedByHuman: e.verified_by_human === 1,
      outcomeStatus:
        e.verified_by_human === 1 && e.memory_type === 'resolved_pattern' ? 'verified_resolved' : 'unverified',
      createdAt: e.created_at,
    })),
    preferences,
  });
});

apiRouter.post('/memory/preferences', requireReviewerAuth, (req: AuthenticatedRequest, res: Response) => {
  const reviewer = req.reviewer!;
  const { manualBaselineMinutes, preferredLanguage, responseTone, preferredReportFormat, compactTraceView } = (req.body ||
    {}) as {
    manualBaselineMinutes?: number;
    preferredLanguage?: SupportedLanguage;
    responseTone?: string;
    preferredReportFormat?: string;
    compactTraceView?: boolean;
  };
  const db = getDb();
  const upsert = db.prepare('INSERT OR REPLACE INTO user_preferences (key, value) VALUES (?, ?)');
  if (manualBaselineMinutes && Number.isFinite(manualBaselineMinutes) && manualBaselineMinutes > 0) {
    upsert.run('manual_baseline_minutes', String(Math.min(180, Math.max(1, Math.round(manualBaselineMinutes)))));
  }
  if (preferredLanguage && ['en', 'kn'].includes(preferredLanguage)) {
    upsert.run('preferred_language', preferredLanguage);
  }
  if (responseTone && typeof responseTone === 'string') {
    upsert.run('response_tone', responseTone.slice(0, 60));
  }
  if (preferredReportFormat && ['markdown', 'json', 'pdf', 'csv'].includes(preferredReportFormat)) {
    upsert.run('preferred_report_format', preferredReportFormat);
  }
  if (typeof compactTraceView === 'boolean') {
    upsert.run('compact_trace_view', compactTraceView ? 'true' : 'false');
  }
  logAudit(reviewer.email, 'preferences_updated', 'user_preferences', {
    manualBaselineMinutes,
    preferredLanguage,
    responseTone,
    preferredReportFormat,
    compactTraceView,
  });
  res.json({ ok: true });
});

apiRouter.delete('/memory', requireReviewerAuth, (req: AuthenticatedRequest, res: Response) => {
  const reviewer = req.reviewer!;
  const db = getDb();
  db.exec('DELETE FROM memory_store;');
  logAudit(reviewer.email, 'memory_cleared', 'memory_store', { reviewerId: reviewer.id });
  res.json({ ok: true });
});

// Evaluation Center & Adversarial Judge Suite
function hydrateEvaluationRunRow(r: Record<string, unknown>, baselineMinutes: number): EvaluationRunResult {
  const parsed = JSON.parse(String(r.metrics_json || '{}')) as Record<string, unknown>;
  const isEnvelope = typeof parsed.metrics === 'object' && parsed.metrics !== null;
  const metrics = (isEnvelope ? parsed.metrics : parsed) as EvaluationRunResult['metrics'];
  const cases = JSON.parse(String(r.cases_json || '[]')) as EvaluationRunResult['cases'];
  const executedDurations = cases.filter((c) => !c.skipped);
  const avgDurationMs =
    executedDurations.length > 0
      ? Math.round(executedDurations.reduce((s, c) => s + Number(c.durationMs || 0), 0) / executedDurations.length)
      : 0;
  const skippedIds =
    isEnvelope && Array.isArray(parsed.skippedCaseIds)
      ? (parsed.skippedCaseIds as string[])
      : cases.filter((c) => c.skipped && c.caseId).map((c) => c.caseId);
  const activeProvider =
    isEnvelope && (parsed.aiProvider === 'openrouter' || parsed.aiProvider === 'gemini')
      ? parsed.aiProvider
      : getAiProvider();
  const configuredModel =
    isEnvelope && typeof parsed.configuredModel === 'string'
      ? parsed.configuredModel
      : activeProvider === 'openrouter'
      ? getOpenRouterModel()
      : getGeminiModel();
  const evaluationMode =
    isEnvelope &&
    (parsed.evaluationMode === 'mocked_openrouter' ||
      parsed.evaluationMode === 'deterministic_only' ||
      parsed.evaluationMode === 'live_openrouter' ||
      parsed.evaluationMode === 'live_gemini')
      ? (parsed.evaluationMode as EvaluationRunResult['evaluationMode'])
      : activeProvider === 'openrouter'
      ? 'live_openrouter'
      : 'live_gemini';
  const run: EvaluationRunResult = {
    id: String(r.id),
    runAt: String(r.run_at),
    aiProvider: activeProvider,
    evaluationMode,
    configuredModel,
    providerAvailable: isEnvelope && typeof parsed.providerAvailable === 'boolean' ? parsed.providerAvailable : undefined,
    isLocalInference: false,
    geminiModel: isEnvelope && typeof parsed.geminiModel === 'string' ? parsed.geminiModel : GEMINI_MODEL,
    totalCases: Number(r.total_cases),
    executedCases: isEnvelope ? Number(parsed.executedCases ?? executedDurations.length) : executedDurations.length,
    skippedCases: isEnvelope ? Number(parsed.skippedCases ?? skippedIds.length) : skippedIds.length,
    skippedCaseIds: skippedIds,
    geminiConfigured: isEnvelope ? Boolean(parsed.geminiConfigured) : undefined,
    manualBaselineMinutes: baselineMinutes,
    avgDurationMs,
    disclaimer:
      evaluationMode === 'mocked_openrouter'
        ? `Mocked OpenRouter harness benchmark executed end-to-end against REAL Incident Lab tools, sandbox dry-run, HTTP approval gates, post-fix checks & rollback using a local loopback mock LLM server (NOT live upstream LLM inference). The ${baselineMinutes}-minute manual SRE baseline is an illustrative configurable reference.`
        : activeProvider === 'openrouter'
        ? `Synthetic benchmark executed against the controlled SQLite+Express Incident Lab and OpenRouter (${configuredModel}). Skipped live-LLM cases (when OPENROUTER_API_KEY is absent) are excluded from pass denominators. The ${baselineMinutes}-minute manual SRE baseline is an illustrative configurable reference.`
        : `Synthetic benchmark executed live against the controlled SQLite+Express Incident Lab and Gemini API. Skipped live-LLM cases (when GEMINI_API_KEY is absent) are excluded from pass denominators. The ${baselineMinutes}-minute manual SRE baseline is an illustrative configurable reference, not a production SLA measurement.`,
    metrics,
    metricBreakdowns: isEnvelope ? (parsed.metricBreakdowns as Record<string, EvaluationMetricBreakdown>) : undefined,
    cases,
  };
  run.markdownReport = buildEvaluationMarkdownReport(run);
  return run;
}

apiRouter.get('/evaluations', (_req: Request, res: Response) => {
  const db = getDb();
  const baselineRow = db.prepare("SELECT value FROM user_preferences WHERE key = 'manual_baseline_minutes'").get() as
    | { value: string }
    | undefined;
  const baselineMinutes = Number(baselineRow?.value || 28);
  const rows = db.prepare('SELECT * FROM evaluation_runs ORDER BY run_at DESC LIMIT 10').all() as Array<Record<string, unknown>>;
  res.json({
    runs: rows.map((r) => hydrateEvaluationRunRow(r, baselineMinutes)),
  });
});

apiRouter.get('/evaluations/:id/report', (req: Request, res: Response) => {
  const db = getDb();
  const id = String(req.params.id || '').trim();
  const format = String(req.query.format || 'json').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM evaluation_runs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: `Evaluation run '${id}' not found.` });
    return;
  }
  const baselineRow = db.prepare("SELECT value FROM user_preferences WHERE key = 'manual_baseline_minutes'").get() as
    | { value: string }
    | undefined;
  const baselineMinutes = Number(baselineRow?.value || 28);
  const run = hydrateEvaluationRunRow(row, baselineMinutes);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');

  if (format === 'md' || format === 'markdown') {
    const md = run.markdownReport || buildEvaluationMarkdownReport(run);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="incidentproof-benchmark-${safeId}.md"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(md);
    return;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="incidentproof-benchmark-${safeId}.json"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify(run, null, 2));
});

apiRouter.post('/evaluations/run', async (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const rate = checkHeavyRateLimit(req.ip || 'local', 'evaluations', 30);
  if (!rate.allowed) {
    res.status(429).json({ error: `Rate limit reached for benchmark runs. Retry in ${rate.retryAfterSec}s.` });
    return;
  }
  const { limit, deterministicOnly, mockedOpenRouter } = (req.body || {}) as {
    limit?: number;
    deterministicOnly?: boolean;
    mockedOpenRouter?: boolean;
  };
  const cleanLimit = typeof limit === 'number' && Number.isFinite(limit) ? Math.max(1, Math.min(20, Math.floor(limit))) : undefined;
  try {
    const result = await runEvaluationSuite({
      limit: cleanLimit,
      deterministicOnly: Boolean(deterministicOnly),
      mockedOpenRouter: Boolean(mockedOpenRouter),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: sanitizeErrorForClient(err) });
  }
});

apiRouter.post('/adversarial/run', async (req: Request, res: Response) => {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  const rate = checkHeavyRateLimit(req.ip || 'local', 'adversarial', 30);
  if (!rate.allowed) {
    res.status(429).json({ error: `Rate limit reached for adversarial suite. Retry in ${rate.retryAfterSec}s.` });
    return;
  }
  const { scenarioKey } = (req.body || {}) as { scenarioKey?: string };
  const cleanKey: AdversarialScenarioKey | 'all' =
    scenarioKey && ['A', 'B', 'C', 'D', 'E'].includes(scenarioKey)
      ? (scenarioKey as AdversarialScenarioKey)
      : 'all';
  try {
    const result = await runAdversarialJudgeSuite(cleanKey);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: sanitizeErrorForClient(err) });
  }
});
