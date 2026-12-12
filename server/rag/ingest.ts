import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import {
  CHUNK_OVERLAP_CHARS,
  CHUNK_TARGET_CHARS,
  CLAUDE_ALIASES,
  DATA_DIR,
  HACKERRANK_ALIASES,
  KB_CORPUS_VERSION,
  REPO_ROOT,
  TICKETS_DIR,
  VISA_PATH_MAP,
} from '../config.ts';
import { getDb, logAudit } from '../db/database.ts';

interface ParsedDoc {
  relPath: string;
  absPath: string;
  company: string;
  productArea: string;
  title: string;
  breadcrumbs: string[];
  sourceUrl: string;
  lastUpdated: string;
  body: string;
  isRedirect: boolean;
}

interface RawChunk {
  chunkId: string;
  path: string;
  company: string;
  productArea: string;
  title: string;
  sectionTitle: string;
  breadcrumbs: string[];
  sourceUrl: string;
  lastUpdated: string;
  text: string;
  charStart: number;
  charEnd: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were',
  'will', 'your', 'you', 'can', 'not', 'have', 'has', 'had', 'but', 'they',
  'their', 'what', 'when', 'where', 'which', 'who', 'how', 'all', 'any',
  'into', 'about', 'there', 'then', 'than', 'also', 'only', 'more', 'some',
  'such', 'use', 'using', 'used', 'see', 'may', 'one', 'two', 'our', 'out',
]);

export function tokenizeText(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function slugify(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[()]/g, '');
}

function deriveProductArea(company: string, breadcrumbs: string[], absPath: string): string {
  if (company === 'Visa') {
    const rel = path.relative(path.join(DATA_DIR, 'visa'), absPath).replace(/\\/g, '/');
    const parts = rel.split('/');
    for (let depth = parts.length; depth >= 1; depth--) {
      const key = parts.slice(0, depth).join('/').replace(/\.md$/i, '');
      if (VISA_PATH_MAP[key]) return VISA_PATH_MAP[key];
    }
    return 'general_support';
  }
  if (breadcrumbs.length > 0) {
    const slug = slugify(breadcrumbs[0]);
    const aliases = company === 'HackerRank' ? HACKERRANK_ALIASES : CLAUDE_ALIASES;
    return aliases[slug] || slug || 'general';
  }
  const companyDir = path.join(DATA_DIR, company.toLowerCase());
  const rel = path.relative(companyDir, absPath).replace(/\\/g, '/');
  const parts = rel.split('/');
  if (parts.length >= 2) return slugify(parts[0]) || 'general';
  return 'general';
}

function isRedirectDoc(body: string): boolean {
  if (body.length > 800) return false;
  const lower = body.toLowerCase();
  const phrases = ['has moved', 'has been moved', 'moved to', 'redirected to', 'view the guide', 'view the submission guide'];
  return phrases.some((p) => lower.includes(p));
}

function walkMarkdownFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdownFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(full);
    }
  }
  return results;
}

function parseMarkdownDoc(absPath: string): ParsedDoc | null {
  if (path.basename(absPath) === 'index.md') return null;
  try {
    const raw = fs.readFileSync(absPath, 'utf-8');
    const parsed = matter(raw);
    const body = (parsed.content || '').trim();
    if (!body) return null;
    const relToData = path.relative(DATA_DIR, absPath).replace(/\\/g, '/');
    const topDir = relToData.split('/')[0];
    const company =
      topDir === 'hackerrank'
        ? 'HackerRank'
        : topDir === 'claude'
        ? 'Claude'
        : topDir === 'visa'
        ? 'Visa'
        : topDir === 'runbooks'
        ? 'PlatformSRE'
        : topDir;
    const meta = (parsed.data || {}) as Record<string, unknown>;
    let breadcrumbs: string[] = [];
    if (Array.isArray(meta.breadcrumbs)) {
      breadcrumbs = meta.breadcrumbs.map((b) => String(b));
    } else if (meta.breadcrumbs) {
      breadcrumbs = [String(meta.breadcrumbs)];
    }
    const title = String(meta.title || path.basename(absPath, '.md'));
    const sourceUrl = String(meta.source_url || meta.final_url || '');
    const lastUpdated = String(meta.last_updated_iso || meta.last_updated_exact || meta.last_modified || meta.last_updated || '');
    const productArea = deriveProductArea(company, breadcrumbs, absPath);
    const relPath = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');

    return {
      relPath,
      absPath,
      company,
      productArea,
      title,
      breadcrumbs,
      sourceUrl,
      lastUpdated,
      body,
      isRedirect: isRedirectDoc(body),
    };
  } catch {
    return null;
  }
}

function splitByHeadings(body: string): Array<[string, string]> {
  const headingRx = /^(#{1,3})\s+(.+)$/gm;
  const matches = Array.from(body.matchAll(headingRx));
  if (matches.length === 0) return [['', body]];
  const sections: Array<[string, string]> = [];
  if (matches[0].index && matches[0].index > 0) {
    const preamble = body.slice(0, matches[0].index).trim();
    if (preamble) sections.push(['', preamble]);
  }
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const start = m.index ?? 0;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? body.length) : body.length;
    const secText = body.slice(start, end).trim();
    if (secText) sections.push([m[2].trim(), secText]);
  }
  return sections;
}

function splitLongSection(text: string): string[] {
  if (text.length <= CHUNK_TARGET_CHARS) return [text];
  const pieces: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + CHUNK_TARGET_CHARS);
    if (end < text.length) {
      const nl = text.lastIndexOf('\n', end);
      if (nl > start + Math.floor(CHUNK_TARGET_CHARS * 0.5)) {
        end = nl;
      }
    }
    const piece = text.slice(start, end).trim();
    if (piece) pieces.push(piece);
    if (end >= text.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP_CHARS);
  }
  return pieces;
}

function chunkDoc(doc: ParsedDoc): RawChunk[] {
  const chunks: RawChunk[] = [];
  if (doc.isRedirect || doc.body.length <= CHUNK_TARGET_CHARS) {
    chunks.push({
      chunkId: `${doc.relPath}#0`,
      path: doc.relPath,
      company: doc.company,
      productArea: doc.productArea,
      title: doc.title,
      sectionTitle: doc.title,
      breadcrumbs: doc.breadcrumbs,
      sourceUrl: doc.sourceUrl,
      lastUpdated: doc.lastUpdated,
      text: doc.body,
      charStart: 0,
      charEnd: doc.body.length,
    });
    return chunks;
  }

  const sections = splitByHeadings(doc.body);
  let idx = 0;
  let cursor = 0;
  for (const [sectionTitle, sectionText] of sections) {
    const pieces = sectionText.length <= CHUNK_TARGET_CHARS ? [sectionText] : splitLongSection(sectionText);
    for (const piece of pieces) {
      const probe = piece.slice(0, Math.min(piece.length, 150));
      let charStart = doc.body.indexOf(probe, cursor);
      if (charStart < 0) charStart = cursor;
      const charEnd = charStart + piece.length;
      cursor = Math.max(cursor, charEnd);
      chunks.push({
        chunkId: `${doc.relPath}#${idx}`,
        path: doc.relPath,
        company: doc.company,
        productArea: doc.productArea,
        title: doc.title,
        sectionTitle: sectionTitle || doc.title,
        breadcrumbs: doc.breadcrumbs,
        sourceUrl: doc.sourceUrl,
        lastUpdated: doc.lastUpdated,
        text: piece,
        charStart,
        charEnd,
      });
      idx++;
    }
  }
  return chunks;
}

export function ensureKbIndexed(force = false): { docCount: number; chunkCount: number; alreadyIndexed: boolean } {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM kb_chunks').get() as { cnt: number };
  const versionRow = db.prepare("SELECT value FROM kb_meta WHERE key = 'corpus_version'").get() as
    | { value: string }
    | undefined;
  if (!force && countRow.cnt > 0 && versionRow?.value === KB_CORPUS_VERSION) {
    const metaRow = db.prepare("SELECT value FROM kb_meta WHERE key = 'doc_count'").get() as { value: string } | undefined;
    return {
      docCount: metaRow ? Number(metaRow.value) : 775,
      chunkCount: countRow.cnt,
      alreadyIndexed: true,
    };
  }

  const docs: ParsedDoc[] = [];
  for (const companySub of ['runbooks', 'hackerrank', 'claude', 'visa']) {
    const files = walkMarkdownFiles(path.join(DATA_DIR, companySub));
    for (const f of files) {
      const parsed = parseMarkdownDoc(f);
      if (parsed) docs.push(parsed);
    }
  }

  const chunks: RawChunk[] = [];
  for (const d of docs) {
    chunks.push(...chunkDoc(d));
  }

  // Compute document frequency across chunks for TF-IDF vector arm
  const df = new Map<string, number>();
  const chunkTokens: Array<Map<string, number>> = [];
  for (const ch of chunks) {
    const tokens = tokenizeText(`${ch.company} ${ch.title} ${ch.sectionTitle} ${ch.breadcrumbs.join(' ')} ${ch.text}`);
    const tf = new Map<string, number>();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) || 0) + 1);
    }
    chunkTokens.push(tf);
    for (const tok of tf.keys()) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  const N = Math.max(1, chunks.length);
  const idfMap = new Map<string, number>();
  for (const [term, docFreq] of df.entries()) {
    if (docFreq >= 1 && docFreq <= N * 0.85) {
      idfMap.set(term, Math.log((N + 1) / (docFreq + 1)) + 1);
    }
  }

  db.exec('BEGIN TRANSACTION');
  try {
    db.exec('DELETE FROM kb_chunks; DELETE FROM kb_chunks_fts; DELETE FROM kb_idf;');

    const insIdf = db.prepare('INSERT INTO kb_idf (term, idf) VALUES (?, ?)');
    for (const [term, idf] of idfMap.entries()) {
      insIdf.run(term, idf);
    }

    const insChunk = db.prepare(`
      INSERT INTO kb_chunks (
        chunk_id, path, company, product_area, title, section_title,
        breadcrumbs_json, source_url, last_updated, text, char_start, char_end, tfidf_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insFts = db.prepare(`
      INSERT INTO kb_chunks_fts (chunk_id, company, product_area, title, section_title, text)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const tf = chunkTokens[i];
      const vec: Record<string, number> = {};
      let normSq = 0;
      for (const [term, count] of tf.entries()) {
        const idf = idfMap.get(term);
        if (!idf) continue;
        const w = (1 + Math.log(count)) * idf;
        vec[term] = w;
        normSq += w * w;
      }
      const norm = Math.sqrt(normSq) || 1;
      // Keep top 80 weighted terms per chunk for fast cosine similarity
      const entries = Object.entries(vec)
        .map(([k, v]) => [k, Number((v / norm).toFixed(4))] as const)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 80);
      const compactVec: Record<string, number> = {};
      for (const [k, v] of entries) compactVec[k] = v;

      insChunk.run(
        ch.chunkId,
        ch.path,
        ch.company,
        ch.productArea,
        ch.title,
        ch.sectionTitle,
        JSON.stringify(ch.breadcrumbs),
        ch.sourceUrl,
        ch.lastUpdated,
        ch.text,
        ch.charStart,
        ch.charEnd,
        JSON.stringify(compactVec)
      );
      insFts.run(ch.chunkId, ch.company, ch.productArea, ch.title, ch.sectionTitle, ch.text);
    }

    const upsertMeta = db.prepare('INSERT OR REPLACE INTO kb_meta (key, value) VALUES (?, ?)');
    upsertMeta.run('doc_count', String(docs.length));
    upsertMeta.run('chunk_count', String(chunks.length));
    upsertMeta.run('corpus_version', KB_CORPUS_VERSION);
    upsertMeta.run('indexed_at', new Date().toISOString());

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit('system', 'kb_indexed', 'kb_chunks', { docCount: docs.length, chunkCount: chunks.length });
  return { docCount: docs.length, chunkCount: chunks.length, alreadyIndexed: false };
}

export function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let curRow: string[] = [];
  let curField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        curField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        curField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        curRow.push(curField);
        curField = '';
      } else if (ch === '\r' && next === '\n') {
        curRow.push(curField);
        rows.push(curRow);
        curRow = [];
        curField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        curRow.push(curField);
        rows.push(curRow);
        curRow = [];
        curField = '';
      } else {
        curField += ch;
      }
    }
  }
  if (curField.length > 0 || curRow.length > 0) {
    curRow.push(curField);
    rows.push(curRow);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < rows.length; r++) {
    const vals = rows[r];
    if (vals.every((v) => !v.trim())) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (vals[c] ?? '').trim();
    }
    out.push(obj);
  }
  return out;
}

function normalizeCompany(raw: string): string {
  const s = (raw || '').trim();
  if (!s || s.toLowerCase() === 'none' || s.toLowerCase() === 'null') return '';
  for (const c of ['HackerRank', 'Claude', 'Visa']) {
    if (s.toLowerCase() === c.toLowerCase()) return c;
  }
  return s;
}

function inferErrorMetadata(issue: string, subject: string, company: string): { errorCode: string; env: string; logs: string; priority: string } {
  const blob = `${subject} ${issue}`.toLowerCase();
  if (blob.includes('zoom connectivity') || blob.includes('compatible check')) {
    return {
      errorCode: 'ERR_ZOOM_COMPAT_502',
      env: 'Browser / WebRTC Pre-check',
      logs: '[2026-12-11T14:22:09Z] WARN compat_check: audio/video=PASS, zoom_ws_tunnel=TIMEOUT (port 8801 blocked)',
      priority: 'high',
    };
  }
  if (blob.includes('bedrock')) {
    return {
      errorCode: 'AWS_BEDROCK_503',
      env: 'AWS Bedrock / us-east-1',
      logs: '[2026-12-11T11:04:18Z] ERROR bedrock_proxy: InvokeModel returned HTTP 503 ServiceUnavailableException',
      priority: 'high',
    };
  }
  if (blob.includes('stopped working completely') || blob.includes('all requests are failing') || blob.includes('all submissions')) {
    return {
      errorCode: 'ERR_SERVICE_OUTAGE_500',
      env: `${company || 'Platform'} Production`,
      logs: '[2026-12-11T16:40:02Z] CRITICAL healthcheck: 5xx error rate 98.4% across all submission endpoints',
      priority: 'critical',
    };
  }
  if (blob.includes('cs_live_')) {
    return {
      errorCode: 'STRIPE_CS_LIVE_PENDING',
      env: 'Billing / Checkout',
      logs: '[2026-12-11T09:12:44Z] INFO billing_webhook: session cs_live_abcdefgh status=requires_payment_method',
      priority: 'medium',
    };
  }
  if (blob.includes('stolen') || blob.includes('identity') || blob.includes('urgent cash')) {
    return {
      errorCode: 'SEC_FRAUD_ALERT',
      env: 'Cardholder Security',
      logs: '[2026-12-11T18:05:11Z] HIGH_RISK fraud_triage: immediate cardholder hotline intervention required',
      priority: 'critical',
    };
  }
  if (blob.includes('google login') || blob.includes('password') || blob.includes('login')) {
    return {
      errorCode: 'HR_AUTH_401',
      env: 'Web Auth / OAuth Login',
      logs: '[2026-12-11T12:18:30Z] WARN auth_portal: user attempted business portal login with developer/Google OAuth account',
      priority: 'medium',
    };
  }
  return {
    errorCode: company ? `${company.toUpperCase()}_SUP_200` : 'GEN_TKT_100',
    env: `${company || 'Cross-Domain'} Portal`,
    logs: `[2026-12-11T10:00:00Z] INFO ticket_ingested: queued for triage`,
    priority: 'medium',
  };
}

export function seedInitialTickets(): { inserted: number } {
  const db = getDb();
  const now = new Date().toISOString();

  const insIgnore = db.prepare(`
    INSERT OR IGNORE INTO tickets (
      id, row_index, customer_name, customer_email, company, subject, issue,
      error_code, environment, technical_logs, status, priority, product_area, request_type, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let count = 0;

  // 1. Always ensure curated demo & audit tickets (TKT-1042..TKT-1046) exist idempotently
  const demoTickets = [
    {
      id: 'TKT-1042',
      rowIndex: 1042,
      customerName: 'Aarav Mehta',
      customerEmail: 'aarav.mehta@example-dev.org',
      company: 'HackerRank',
      subject: 'Login failure on HackerRank account created with Google sign-in',
      issue:
        'I cannot log in to my HackerRank Community account. When I enter my email on the login screen it says "Please use a valid business email address to sign up" and throws HR_AUTH_401. I originally signed up with Google login, cleared my cache once, and need to know if my account is locked or if engineering needs to reset it.',
      errorCode: 'HR_AUTH_401',
      environment: 'HackerRank Web Auth / Google OAuth',
      technicalLogs:
        '[2026-12-11T21:14:05Z] WARN auth_gateway: HR_AUTH_401 invalid portal_type=business_work for community_oauth_user (provider=google)\n[2026-12-11T21:14:07Z] INFO session_check: account_status=ACTIVE, no lockout flags, cached credentials mismatch',
      status: 'open',
      priority: 'high',
      productArea: 'community',
      requestType: 'product_issue',
      source: 'demo',
    },
    {
      id: 'TKT-1043',
      rowIndex: 1043,
      customerName: 'Priya Nair',
      customerEmail: 'priya.nair@example-dev.org',
      company: 'HackerRank',
      subject: 'Wrong login page error and saved browser password blocking HackerRank sign-in',
      issue:
        'Seeing "Please use a valid business email address to sign up" when trying to sign into my HackerRank developer profile (HR_AUTH_401). Previously authenticated with Google OAuth.',
      errorCode: 'HR_AUTH_401',
      environment: 'HackerRank Web Auth / Chrome 131',
      technicalLogs:
        '[2026-12-09T09:42:11Z] WARN auth_gateway: HR_AUTH_401 developer account hit hackerrank.com/work/login instead of hackerrank.com/auth/login; resolved via developer login URL + cache clear.',
      status: 'resolved',
      priority: 'medium',
      productArea: 'community',
      requestType: 'product_issue',
      source: 'seed',
    },
    {
      id: 'TKT-1044',
      rowIndex: 1044,
      customerName: 'Elena Vance',
      customerEmail: 'elena.vance@example-corp.io',
      company: 'Claude',
      subject: 'SAML SSO login loop after domain verification change',
      issue:
        'Our organization enabled SSO on Claude Enterprise and now Console users see an IdP mismatch redirect loop when signing in.',
      errorCode: 'CLAUDE_SSO_409',
      environment: 'Claude Enterprise / Okta SAML 2.0',
      technicalLogs:
        '[2026-12-10T15:30:22Z] WARN sso_acs: parent_org_idp_mismatch for console org; requires parent org merge under Team/Enterprise SSO.',
      status: 'resolved',
      priority: 'high',
      productArea: 'identity_management',
      requestType: 'product_issue',
      source: 'seed',
    },
    {
      id: 'TKT-1045',
      rowIndex: 1045,
      customerName: 'Rohan Kulkarni',
      customerEmail: 'rohan.kulkarni@example-saas.com',
      company: 'HackerRank',
      subject: 'Conflicting login URL and 2FA/SSO policy between Community and HackerRank for Work',
      issue:
        'My corporate email has both an old HackerRank Community developer profile with Google sign-in and a new HackerRank for Work company recruiter invite under SAML SSO. One help page says use Google OAuth on /auth/login, while another says HackerRank for Work requires business SSO on /work/login and forbids personal logins. Can you confirm whether both can share the same email or if SSO overrides it?',
      errorCode: 'HR_PORTAL_CONFLICT',
      environment: 'HackerRank Dual Portal (Community + Work SAML)',
      technicalLogs:
        '[2026-12-11T17:10:03Z] WARN sso_router: email matches community_google_oauth AND work_enterprise_sso_domain (policy conflict)',
      status: 'open',
      priority: 'medium',
      productArea: 'community',
      requestType: 'product_issue',
      source: 'demo',
    },
    {
      id: 'TKT-1046',
      rowIndex: 1046,
      customerName: 'Jordan Lee',
      customerEmail: 'jordan.lee@example-client.net',
      company: '',
      subject: 'Urgent 500 error during integration setup',
      issue:
        'Our production integration started throwing 500 errors after the latest configuration update. Please fix this right away so our team can continue working without downtime.',
      errorCode: '',
      environment: '',
      technicalLogs: '',
      status: 'open',
      priority: 'high',
      productArea: 'general',
      requestType: 'product_issue',
      source: 'demo',
    },
  ];

  for (const t of demoTickets) {
    const res = insIgnore.run(
      t.id,
      t.rowIndex,
      t.customerName,
      t.customerEmail,
      t.company,
      t.subject,
      t.issue,
      t.errorCode,
      t.environment,
      t.technicalLogs,
      t.status,
      t.priority,
      t.productArea,
      t.requestType,
      t.source,
      now,
      now
    );
    if (res.changes > 0) count++;
  }

  const csvExisting = db.prepare("SELECT COUNT(*) as cnt FROM tickets WHERE source = 'seed' AND id LIKE 'TKT-100%'").get() as {
    cnt: number;
  };
  if (csvExisting.cnt > 0) return { inserted: count };

  const ins = insIgnore;

  // 2. Seed all rows from support_tickets/support_tickets.csv
  const mainCsvPath = path.join(TICKETS_DIR, 'support_tickets.csv');
  if (fs.existsSync(mainCsvPath)) {
    const rows = parseCsvRows(fs.readFileSync(mainCsvPath, 'utf-8'));
    rows.forEach((r, idx) => {
      const issue = r.Issue || r.issue || '';
      const subject = r.Subject || r.subject || '(No subject)';
      const company = normalizeCompany(r.Company || r.company || '');
      const meta = inferErrorMetadata(issue, subject, company);
      const id = `TKT-${1001 + idx}`;
      ins.run(
        id,
        idx + 1,
        `Customer ${1001 + idx}`,
        `customer.${1001 + idx}@example-client.com`,
        company,
        subject,
        issue,
        meta.errorCode,
        meta.env,
        meta.logs,
        'open',
        meta.priority,
        'general',
        'product_issue',
        'seed',
        now,
        now
      );
      count++;
    });
  }

  // 3. Seed sample_support_tickets.csv as historical tickets (TKT-2001..TKT-2010) so duplicate/similar incident search finds them too
  const sampleCsvPath = path.join(TICKETS_DIR, 'sample_support_tickets.csv');
  if (fs.existsSync(sampleCsvPath)) {
    const rows = parseCsvRows(fs.readFileSync(sampleCsvPath, 'utf-8'));
    rows.forEach((r, idx) => {
      const issue = r.Issue || r.issue || '';
      const subject = r.Subject || r.subject || '(No subject)';
      const company = normalizeCompany(r.Company || r.company || '');
      const meta = inferErrorMetadata(issue, subject, company);
      const id = `TKT-${2001 + idx}`;
      const st = (r.Status || '').toLowerCase() === 'replied' ? 'resolved' : 'open';
      ins.run(
        id,
        2001 + idx,
        `Sample User ${idx + 1}`,
        `sample.${idx + 1}@example-client.com`,
        company,
        subject,
        issue,
        meta.errorCode,
        meta.env,
        meta.logs,
        st,
        meta.priority,
        (r['Product Area'] || 'general').toLowerCase() || 'general',
        (r['Request Type'] || 'product_issue').toLowerCase() || 'product_issue',
        'seed',
        now,
        now
      );
      count++;
    });
  }

  logAudit('system', 'tickets_seeded', 'tickets', { inserted: count });
  return { inserted: count };
}
