import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { redactSecretsForExport } from '../agent/safety.ts';
import { DB_PATH, DEFAULT_MANUAL_BASELINE_MINUTES } from '../config.ts';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);
  dbInstance = db;
  recoverInterruptedWorkflows(db);
  return db;
}

export function recoverInterruptedWorkflows(targetDb?: DatabaseSync): {
  recoveredApprovals: number;
  recoveredTickets: number;
} {
  const db = targetDb || getDb();
  const now = new Date().toISOString();

  const stuckApprovals = db
    .prepare(`SELECT id, ticket_id FROM approvals WHERE status = 'executing'`)
    .all() as Array<{ id: string; ticket_id: string }>;

  for (const apr of stuckApprovals) {
    db.prepare(
      `UPDATE approvals
       SET status = 'failed',
           decided_at = COALESCE(decided_at, ?),
           reviewer_note = CASE
             WHEN reviewer_note = '' THEN 'Interrupted before execution completed; marked failed on startup.'
             ELSE reviewer_note || ' [Interrupted before completion; recovered on startup]'
           END
       WHERE id = ? AND status = 'executing'`
    ).run(now, apr.id);

    db.prepare(`INSERT INTO audit_log (timestamp, actor, action, target_id, details_json) VALUES (?, ?, ?, ?, ?)`).run(
      now,
      'system_recovery',
      'interrupted_execution_recovered',
      apr.id,
      JSON.stringify({ ticketId: apr.ticket_id, previousStatus: 'executing', recoveredStatus: 'failed' })
    );
  }

  const resetTicketsRes = db
    .prepare(`UPDATE tickets SET status = 'open', updated_at = ? WHERE status = 'investigating'`)
    .run(now);
  const recoveredTickets = Number(resetTicketsRes.changes || 0);
  if (recoveredTickets > 0) {
    db.prepare(`INSERT INTO audit_log (timestamp, actor, action, target_id, details_json) VALUES (?, ?, ?, ?, ?)`).run(
      now,
      'system_recovery',
      'interrupted_tickets_reset',
      'tickets',
      JSON.stringify({ recoveredTickets })
    );
  }

  return {
    recoveredApprovals: stuckApprovals.length,
    recoveredTickets,
  };
}

export function closeDbSafely(): void {
  if (!dbInstance) return;
  try {
    dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore checkpoint errors if database is already closing
  }
  try {
    dbInstance.close();
  } catch {
    // Ignore close errors during shutdown
  } finally {
    dbInstance = null;
  }
}

function ensureColumn(db: DatabaseSync, table: string, column: string, defSql: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${defSql}`);
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kb_chunks (
      chunk_id TEXT PRIMARY KEY,
      path TEXT NOT NULL,
      company TEXT NOT NULL,
      product_area TEXT NOT NULL,
      title TEXT NOT NULL,
      section_title TEXT NOT NULL,
      breadcrumbs_json TEXT NOT NULL,
      source_url TEXT NOT NULL,
      last_updated TEXT NOT NULL,
      text TEXT NOT NULL,
      char_start INTEGER NOT NULL,
      char_end INTEGER NOT NULL,
      tfidf_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_kb_chunks_company ON kb_chunks(company);
    CREATE INDEX IF NOT EXISTS idx_kb_chunks_area ON kb_chunks(product_area);
    CREATE INDEX IF NOT EXISTS idx_kb_chunks_path ON kb_chunks(path);

    CREATE VIRTUAL TABLE IF NOT EXISTS kb_chunks_fts USING fts5(
      chunk_id UNINDEXED,
      company UNINDEXED,
      product_area UNINDEXED,
      title,
      section_title,
      text,
      tokenize='porter unicode61'
    );

    CREATE TABLE IF NOT EXISTS kb_idf (
      term TEXT PRIMARY KEY,
      idf REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kb_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      row_index INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      company TEXT NOT NULL,
      subject TEXT NOT NULL,
      issue TEXT NOT NULL,
      error_code TEXT NOT NULL DEFAULT '',
      environment TEXT NOT NULL DEFAULT '',
      technical_logs TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      priority TEXT NOT NULL DEFAULT 'medium',
      product_area TEXT NOT NULL DEFAULT 'general',
      request_type TEXT NOT NULL DEFAULT 'product_issue',
      source TEXT NOT NULL DEFAULT 'seed',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investigations (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      user_request TEXT NOT NULL,
      language TEXT NOT NULL,
      plan_json TEXT NOT NULL,
      tool_trace_json TEXT NOT NULL,
      decision_json TEXT NOT NULL,
      verification_json TEXT NOT NULL,
      report_json TEXT NOT NULL,
      status TEXT NOT NULL,
      execution_ms INTEGER NOT NULL,
      manual_baseline_min INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviewers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      passcode_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'sre_reviewer',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviewer_sessions (
      token_hash TEXT PRIMARY KEY,
      reviewer_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      investigation_id TEXT NOT NULL,
      ticket_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_summary TEXT NOT NULL,
      proposed_payload_json TEXT NOT NULL,
      consequences TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      idempotency_key TEXT NOT NULL DEFAULT '',
      proposal_hash TEXT NOT NULL DEFAULT '',
      expires_at TEXT,
      reviewer_id TEXT,
      reviewer_name TEXT,
      reviewer_note TEXT NOT NULL DEFAULT '',
      post_verification_json TEXT,
      created_at TEXT NOT NULL,
      decided_at TEXT,
      executed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS outbox_emails (
      id TEXT PRIMARY KEY,
      approval_id TEXT NOT NULL UNIQUE,
      ticket_id TEXT NOT NULL,
      to_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      language TEXT NOT NULL,
      sent_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memory_store (
      id TEXT PRIMARY KEY,
      memory_type TEXT NOT NULL,
      ticket_id TEXT NOT NULL,
      company TEXT NOT NULL,
      product_area TEXT NOT NULL,
      pattern_summary TEXT NOT NULL,
      resolution_summary TEXT NOT NULL,
      confidence REAL NOT NULL,
      verified_by_human INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS evaluation_runs (
      id TEXT PRIMARY KEY,
      run_at TEXT NOT NULL,
      total_cases INTEGER NOT NULL,
      metrics_json TEXT NOT NULL,
      cases_json TEXT NOT NULL
    );

    -- Incident Lab Controlled Environment Tables
    CREATE TABLE IF NOT EXISTS lab_services (
      name TEXT PRIMARY KEY,
      tier TEXT NOT NULL,
      version TEXT NOT NULL,
      health TEXT NOT NULL DEFAULT 'healthy',
      error_rate_pct REAL NOT NULL DEFAULT 0.1,
      latency_p95_ms INTEGER NOT NULL DEFAULT 42,
      config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lab_dependencies (
      from_service TEXT NOT NULL,
      to_service TEXT NOT NULL,
      protocol TEXT NOT NULL,
      criticality TEXT NOT NULL,
      PRIMARY KEY (from_service, to_service)
    );

    CREATE TABLE IF NOT EXISTS lab_deployments (
      id TEXT PRIMARY KEY,
      service TEXT NOT NULL,
      version TEXT NOT NULL,
      deployed_by TEXT NOT NULL,
      deployed_at TEXT NOT NULL,
      summary TEXT NOT NULL,
      config_diff_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS lab_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      service TEXT NOT NULL,
      severity TEXT NOT NULL,
      error_signature TEXT NOT NULL,
      message TEXT NOT NULL,
      trace_id TEXT NOT NULL,
      synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_lab_logs_service_ts ON lab_logs(service, timestamp DESC);

    CREATE TABLE IF NOT EXISTS lab_db_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      active_connections INTEGER NOT NULL,
      max_connections INTEGER NOT NULL,
      blocking_locks INTEGER NOT NULL,
      lock_holder_service TEXT NOT NULL,
      schema_columns_json TEXT NOT NULL,
      failed_tx_count INTEGER NOT NULL,
      recent_db_errors_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lab_snapshots (
      id TEXT PRIMARY KEY,
      reason TEXT NOT NULL,
      services_json TEXT NOT NULL,
      deployments_json TEXT NOT NULL,
      db_state_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lab_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Safe migrations for existing DB files
  ensureColumn(db, 'approvals', 'reviewer_id', 'TEXT');
  ensureColumn(db, 'approvals', 'reviewer_name', 'TEXT');
  ensureColumn(db, 'approvals', 'executed_at', 'TEXT');
  ensureColumn(db, 'approvals', 'idempotency_key', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'approvals', 'proposal_hash', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'approvals', 'expires_at', 'TEXT');
  ensureColumn(db, 'approvals', 'post_verification_json', 'TEXT');

  const upsertPref = db.prepare(`INSERT OR IGNORE INTO user_preferences (key, value) VALUES (?, ?)`);
  upsertPref.run('manual_baseline_minutes', String(DEFAULT_MANUAL_BASELINE_MINUTES));
  upsertPref.run('preferred_language', 'en');
  upsertPref.run('response_tone', 'concise_enterprise');
  upsertPref.run('preferred_report_format', 'markdown');
  upsertPref.run('compact_trace_view', 'false');
}

export function logAudit(actor: string, action: string, targetId: string, details: Record<string, unknown> = {}): void {
  const db = getDb();
  const safeJson = redactSecretsForExport(JSON.stringify(details));
  db.prepare(`INSERT INTO audit_log (timestamp, actor, action, target_id, details_json) VALUES (?, ?, ?, ?, ?)`).run(
    new Date().toISOString(),
    actor,
    action,
    targetId,
    safeJson
  );
}
