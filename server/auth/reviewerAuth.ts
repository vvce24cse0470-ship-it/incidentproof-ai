import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { getDb, logAudit } from '../db/database.ts';
import { ReviewerProfile } from '../types.ts';

export const SESSION_COOKIE_NAME = 'ip_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const AUTH_WINDOW_MS = 5 * 60 * 1000;
const AUTH_MAX_FAILURES = 15;
const authFailureBuckets = new Map<string, { count: number; resetAt: number }>();

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

export function checkAuthRateLimit(clientKey: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const bucket = authFailureBuckets.get(clientKey);
  if (!bucket || bucket.resetAt <= now) {
    return { allowed: true };
  }
  if (bucket.count >= AUTH_MAX_FAILURES) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  return { allowed: true };
}

export function recordAuthFailure(clientKey: string): void {
  const now = Date.now();
  const bucket = authFailureBuckets.get(clientKey);
  if (!bucket || bucket.resetAt <= now) {
    authFailureBuckets.set(clientKey, { count: 1, resetAt: now + AUTH_WINDOW_MS });
  } else {
    bucket.count += 1;
  }
}

export function clearAuthFailures(clientKey: string): void {
  authFailureBuckets.delete(clientKey);
}

export interface AuthenticatedRequest extends Request {
  reviewer?: ReviewerProfile;
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(passcode, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean((process.env.REVIEWER_PASSCODE || '').trim());
}

export function hasClaimedReviewer(): boolean {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM reviewers').get() as { cnt: number };
  return row.cnt > 0;
}

export function getReviewerFromRequest(req: Request): ReviewerProfile | null {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME] || cookies['rf_session'];
  if (!rawToken) return null;

  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT r.id, r.name, r.email, r.role, s.expires_at
       FROM reviewer_sessions s
       JOIN reviewers r ON r.id = s.reviewer_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as unknown as
    | { id: string; name: string; email: string; role: string; expires_at: string }
    | undefined;

  if (!row) return null;
  if (row.expires_at <= now) {
    db.prepare('DELETE FROM reviewer_sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
}

export function createSessionForReviewer(reviewerId: string, req: Request, res: Response): void {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO reviewer_sessions (token_hash, reviewer_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
  ).run(tokenHash, reviewerId, expiresAt, now.toISOString());

  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const cookieAttrs = isHttpsRequest(req)
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';

  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${cookieAttrs}; Max-Age=${maxAge}`
  );
}

export function clearReviewerSession(req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME] || cookies['rf_session'];
  if (rawToken) {
    const db = getDb();
    db.prepare('DELETE FROM reviewer_sessions WHERE token_hash = ?').run(hashToken(rawToken));
  }
  const cookieAttrs = isHttpsRequest(req)
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${cookieAttrs}; Max-Age=0`);
}

export function claimFirstReviewer(params: {
  name: string;
  email: string;
  passcode: string;
}): { ok: boolean; reviewer?: ReviewerProfile; error?: string } {
  if (isEnvPasscodeConfigured()) {
    return {
      ok: false,
      error: 'REVIEWER_PASSCODE environment secret is configured; use Sign In instead of initial claim.',
    };
  }
  const cleanName = params.name.trim();
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanName || !cleanEmail.includes('@') || params.passcode.length < 6) {
    return {
      ok: false,
      error: 'Provide a valid reviewer name, email, and passcode (at least 6 characters).',
    };
  }

  const db = getDb();
  db.exec('BEGIN IMMEDIATE TRANSACTION');
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM reviewers').get() as { cnt: number };
    if (existing.cnt > 0) {
      db.exec('ROLLBACK');
      return { ok: false, error: 'Reviewer account is already claimed. Please sign in.' };
    }
    const id = `REV-${Date.now()}`;
    const hash = hashPasscode(params.passcode);
    db.prepare(
      `INSERT INTO reviewers (id, name, email, passcode_hash, role, created_at) VALUES (?, ?, ?, ?, 'lead_support_reviewer', ?)`
    ).run(id, cleanName, cleanEmail, hash, new Date().toISOString());
    db.exec('COMMIT');

    logAudit(cleanEmail, 'reviewer_claimed_first_run', id, { name: cleanName });
    return {
      ok: true,
      reviewer: { id, name: cleanName, email: cleanEmail, role: 'lead_support_reviewer' },
    };
  } catch (err) {
    db.exec('ROLLBACK');
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function authenticateReviewer(params: {
  email: string;
  passcode: string;
  name?: string;
}): { ok: boolean; reviewer?: ReviewerProfile; error?: string } {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !params.passcode) {
    return { ok: false, error: 'Email and passcode are required.' };
  }

  const envPasscode = (process.env.REVIEWER_PASSCODE || '').trim();
  const db = getDb();

  // Configured env REVIEWER_PASSCODE always takes precedence
  if (envPasscode) {
    const a = Buffer.from(params.passcode);
    const b = Buffer.from(envPasscode);
    const match = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!match) {
      logAudit(cleanEmail, 'reviewer_login_failed', 'auth', { reason: 'invalid_env_passcode' });
      return { ok: false, error: 'Invalid reviewer passcode.' };
    }
    let row = db.prepare('SELECT id, name, email, role FROM reviewers WHERE email = ?').get(cleanEmail) as unknown as
      | ReviewerProfile
      | undefined;
    if (!row) {
      const id = `REV-${Date.now()}`;
      const displayName = (params.name || cleanEmail.split('@')[0]).trim();
      db.prepare(
        `INSERT INTO reviewers (id, name, email, passcode_hash, role, created_at) VALUES (?, ?, ?, 'env_managed', 'support_reviewer', ?)`
      ).run(id, displayName, cleanEmail, new Date().toISOString());
      row = { id, name: displayName, email: cleanEmail, role: 'support_reviewer' };
    }
    logAudit(cleanEmail, 'reviewer_login_success', row.id, { authMode: 'env_passcode' });
    return { ok: true, reviewer: row };
  }

  const row = db.prepare('SELECT id, name, email, role, passcode_hash FROM reviewers WHERE email = ?').get(cleanEmail) as unknown as
    | (ReviewerProfile & { passcode_hash: string })
    | undefined;
  if (!row || !verifyPasscodeHash(params.passcode, row.passcode_hash)) {
    logAudit(cleanEmail, 'reviewer_login_failed', 'auth', { reason: 'invalid_credentials' });
    return { ok: false, error: 'Invalid reviewer email or passcode.' };
  }

  logAudit(cleanEmail, 'reviewer_login_success', row.id, { authMode: 'scrypt_db' });
  return {
    ok: true,
    reviewer: { id: row.id, name: row.name, email: row.email, role: row.role },
  };
}

export function checkCsrfOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin) {
    if (!host) return false;
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) return false;
    } catch {
      return false;
    }
  }
  if (req.headers['x-requested-with'] === 'IncidentProof' || req.headers['x-requested-with'] === 'ResolveFlow') {
    return true;
  }
  return Boolean(origin && host);
}

export function requireReviewerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'CSRF check failed: missing X-Requested-With or matching Origin.' });
    return;
  }
  const reviewer = getReviewerFromRequest(req);
  if (!reviewer) {
    res.status(401).json({
      error: 'Reviewer authentication required. Please sign in to the Approval Center before executing consequential actions.',
    });
    return;
  }
  req.reviewer = reviewer;
  next();
}
