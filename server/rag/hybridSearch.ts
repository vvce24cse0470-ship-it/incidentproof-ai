import fs from 'fs';
import path from 'path';
import {
  DATA_DIR,
  DEFAULT_RERANK_CANDIDATES,
  DEFAULT_TOP_K,
  HYBRID_FTS_WEIGHT,
  HYBRID_VECTOR_WEIGHT,
  REPO_ROOT,
  RRF_K,
} from '../config.ts';
import { getDb } from '../db/database.ts';
import { KbHit, RetrievalAnalysis } from '../types.ts';
import { tokenizeText } from './ingest.ts';

export interface SearchFilters {
  company?: string;
  productArea?: string;
}

function sanitizeFtsQuery(rawQuery: string): string {
  const tokens = tokenizeText(rawQuery);
  if (tokens.length === 0) return '';
  // Use OR across tokenized terms so BM25 naturally ranks multi-term matches highest
  return tokens
    .slice(0, 14)
    .map((t) => `"${t.replace(/"/g, '')}"`)
    .join(' OR ');
}

function normalizeCompanyFilter(company?: string): string | undefined {
  if (!company) return undefined;
  const c = company.trim().toLowerCase();
  if (c === 'platformsre' || c === 'platform_sre' || c === 'runbooks' || c === 'sre') return 'PlatformSRE';
  if (c === 'hackerrank') return 'HackerRank';
  if (c === 'claude') return 'Claude';
  if (c === 'visa') return 'Visa';
  return undefined;
}

export function analyzeRetrievalEvidence(hits: KbHit[], collapsedDuplicates = 0): RetrievalAnalysis {
  if (hits.length === 0) {
    return {
      deduplicatedCount: 0,
      collapsedDuplicates,
      hasContradictoryEvidence: false,
      contradictionNotes: 'No matching documentation passages returned.',
      evidenceStrength: 'none',
    };
  }

  const topScore = hits[0]?.score ?? 0;
  const evidenceStrength: RetrievalAnalysis['evidenceStrength'] =
    topScore >= 0.014 ? 'strong' : topScore >= 0.008 ? 'moderate' : 'weak';

  const topHits = hits.slice(0, 4);
  const companies = new Set(topHits.map((h) => h.company).filter(Boolean));
  const combinedSnippets = topHits.map((h) => `${h.title} ${h.snippet}`.toLowerCase());

  const notes: string[] = [];
  let hasContradiction = false;

  if (companies.size > 1) {
    hasContradiction = true;
    notes.push(`Top hits span multiple products (${Array.from(companies).join(', ')}).`);
  }

  // Flag genuine policy divergence: e.g., one hit allows self-serve/personal OAuth while another mandates enterprise SSO/admin-only restriction
  const hasSelfServeAllow = combinedSnippets.some((s) =>
    /\b(self[- ]?serve|google\s+login|can\s+reset|individual\s+developer)\b/i.test(s)
  );
  const hasEnterpriseRestrict = combinedSnippets.some((s) =>
    /\b(not\s+supported|deprecated|forbids|sso\s+overrides|admin\s+only|cannot\s+use\s+personal)\b/i.test(s)
  );
  if (hasSelfServeAllow && hasEnterpriseRestrict && topHits.length >= 2) {
    hasContradiction = true;
    notes.push(
      'Top retrieved articles contain diverging policy/restriction conditions across portals; verify full article bodies before advising.'
    );
  }

  return {
    deduplicatedCount: hits.length,
    collapsedDuplicates,
    hasContradictoryEvidence: hasContradiction,
    contradictionNotes:
      notes.join(' ') ||
      (evidenceStrength === 'weak'
        ? 'Low hybrid relevance score; treat retrieved matches cautiously.'
        : 'Consistent documentation signals.'),
    evidenceStrength,
  };
}

export function hybridSearchWithAnalysis(
  query: string,
  options: {
    filters?: SearchFilters;
    topK?: number;
    rerankCandidates?: number;
    deduplicateByPath?: boolean;
  } = {}
): { hits: KbHit[]; analysis: RetrievalAnalysis } {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) {
    return {
      hits: [],
      analysis: analyzeRetrievalEvidence([], 0),
    };
  }

  const db = getDb();
  const topK = Math.max(1, Math.min(options.topK ?? DEFAULT_TOP_K, 15));
  const candLimit = options.rerankCandidates ?? DEFAULT_RERANK_CANDIDATES;
  const company = normalizeCompanyFilter(options.filters?.company);
  const productArea = options.filters?.productArea?.trim().toLowerCase() || undefined;
  const deduplicateByPath = options.deduplicateByPath !== false;

  // 1. BM25 Arm via SQLite FTS5
  const ftsQuery = sanitizeFtsQuery(cleanQuery);
  const ftsRanks = new Map<string, number>();
  const rowCache = new Map<string, Record<string, unknown>>();

  if (ftsQuery) {
    let sql = `
      SELECT c.*, bm25(kb_chunks_fts, 1.0, 2.0, 1.5, 1.0) AS bm25_score
      FROM kb_chunks_fts f
      JOIN kb_chunks c ON c.chunk_id = f.chunk_id
      WHERE kb_chunks_fts MATCH ?
    `;
    const params: Array<string | number> = [ftsQuery];
    if (company) {
      sql += ` AND c.company = ?`;
      params.push(company);
    }
    if (productArea) {
      sql += ` AND c.product_area = ?`;
      params.push(productArea);
    }
    sql += ` ORDER BY bm25_score ASC LIMIT ?`;
    params.push(candLimit);

    try {
      const ftsRows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
      ftsRows.forEach((row, idx) => {
        const cid = String(row.chunk_id);
        ftsRanks.set(cid, idx + 1);
        rowCache.set(cid, row);
      });
    } catch {
      // Fall back gracefully to vector arm if FTS syntax encounters edge tokens
    }
  }

  // 2. Sparse/Dense Statistical TF-IDF Cosine Arm
  const qTokens = tokenizeText(cleanQuery);
  const qTf = new Map<string, number>();
  for (const t of qTokens) qTf.set(t, (qTf.get(t) || 0) + 1);

  const qVec = new Map<string, number>();
  let qNormSq = 0;
  if (qTf.size > 0) {
    const placeholders = Array.from(qTf.keys()).map(() => '?').join(',');
    const idfRows = db
      .prepare(`SELECT term, idf FROM kb_idf WHERE term IN (${placeholders})`)
      .all(...Array.from(qTf.keys())) as Array<{ term: string; idf: number }>;
    const idfLookup = new Map(idfRows.map((r) => [r.term, r.idf]));
    for (const [term, count] of qTf.entries()) {
      const idf = idfLookup.get(term) ?? 1.5;
      const w = (1 + Math.log(count)) * idf;
      qVec.set(term, w);
      qNormSq += w * w;
    }
  }
  const qNorm = Math.sqrt(qNormSq) || 1;
  for (const [k, v] of qVec.entries()) qVec.set(k, v / qNorm);

  let vecSql = `SELECT * FROM kb_chunks WHERE 1=1`;
  const vecParams: string[] = [];
  if (company) {
    vecSql += ` AND company = ?`;
    vecParams.push(company);
  }
  if (productArea) {
    vecSql += ` AND product_area = ?`;
    vecParams.push(productArea);
  }
  const allCandidates = db.prepare(vecSql).all(...vecParams) as Array<Record<string, unknown>>;

  const vecScored: Array<{ cid: string; sim: number; row: Record<string, unknown> }> = [];
  for (const row of allCandidates) {
    const cid = String(row.chunk_id);
    const vecObj = JSON.parse(String(row.tfidf_json || '{}')) as Record<string, number>;
    let dot = 0;
    for (const [term, qWeight] of qVec.entries()) {
      const cWeight = vecObj[term];
      if (cWeight) dot += qWeight * cWeight;
    }
    if (dot > 0) {
      vecScored.push({ cid, sim: dot, row });
    }
  }
  vecScored.sort((a, b) => b.sim - a.sim || a.cid.localeCompare(b.cid));
  const vecRanks = new Map<string, number>();
  vecScored.slice(0, candLimit).forEach((item, idx) => {
    vecRanks.set(item.cid, idx + 1);
    if (!rowCache.has(item.cid)) rowCache.set(item.cid, item.row);
  });

  // 3. Reciprocal Rank Fusion (RRF)
  const rrfScores = new Map<string, number>();
  for (const [cid, rank] of ftsRanks.entries()) {
    rrfScores.set(cid, (rrfScores.get(cid) || 0) + HYBRID_FTS_WEIGHT / (RRF_K + rank));
  }
  for (const [cid, rank] of vecRanks.entries()) {
    rrfScores.set(cid, (rrfScores.get(cid) || 0) + HYBRID_VECTOR_WEIGHT / (RRF_K + rank));
  }

  const ranked = Array.from(rrfScores.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const selected: Array<[string, number]> = [];
  const seenPaths = new Set<string>();
  let collapsedDuplicates = 0;

  for (const entry of ranked) {
    const row = rowCache.get(entry[0]);
    if (!row) continue;
    const docPath = String(row.path || '');
    if (deduplicateByPath && seenPaths.has(docPath)) {
      collapsedDuplicates++;
      continue;
    }
    seenPaths.add(docPath);
    selected.push(entry);
    if (selected.length >= topK) break;
  }

  const hits: KbHit[] = selected.map(([cid, score]) => {
    const row = rowCache.get(cid)!;
    const text = String(row.text || '');
    const snippet = text.length > 600 ? `${text.slice(0, 600)}...` : text;
    return {
      chunkId: cid,
      path: String(row.path || ''),
      company: String(row.company || ''),
      productArea: String(row.product_area || ''),
      title: String(row.title || ''),
      sectionTitle: String(row.section_title || ''),
      breadcrumbs: JSON.parse(String(row.breadcrumbs_json || '[]')) as string[],
      sourceUrl: String(row.source_url || ''),
      snippet,
      score: Number(score.toFixed(5)),
      bm25Rank: ftsRanks.get(cid),
      vectorRank: vecRanks.get(cid),
      charStart: Number(row.char_start || 0),
      charEnd: Number(row.char_end || 0),
    };
  });

  return {
    hits,
    analysis: analyzeRetrievalEvidence(hits, collapsedDuplicates),
  };
}

export function hybridSearch(
  query: string,
  options: {
    filters?: SearchFilters;
    topK?: number;
    rerankCandidates?: number;
    deduplicateByPath?: boolean;
  } = {}
): KbHit[] {
  return hybridSearchWithAnalysis(query, options).hits;
}

function resolveSafeDataPath(rawPath: string): string | null {
  const clean = (rawPath || '').trim();
  if (!clean || clean.includes('\0')) return null;
  const baseDir = fs.realpathSync(path.resolve(DATA_DIR));
  const candidate = clean.startsWith('data/') || clean.startsWith('data\\')
    ? path.resolve(REPO_ROOT, clean)
    : path.resolve(baseDir, clean);

  if (!candidate.startsWith(baseDir + path.sep) && candidate !== baseDir) {
    return null;
  }
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    return null;
  }
  try {
    const realCandidate = fs.realpathSync(candidate);
    if (!realCandidate.startsWith(baseDir + path.sep) && realCandidate !== baseDir) {
      return null;
    }
    return realCandidate;
  } catch {
    return null;
  }
}

export function readKbDoc(docPath: string, maxChars = 8000): {
  path: string;
  body?: string;
  truncated?: boolean;
  charCount?: number;
  error?: string;
} {
  const resolved = resolveSafeDataPath(docPath);
  if (!resolved) {
    return { path: docPath, error: `Path not found or outside data/: ${docPath}` };
  }
  try {
    let text = fs.readFileSync(resolved, 'utf-8');
    let truncated = false;
    if (text.length > maxChars) {
      text = `${text.slice(0, maxChars)}\n\n[...truncated]`;
      truncated = true;
    }
    return {
      path: path.relative(REPO_ROOT, resolved).replace(/\\/g, '/'),
      body: text,
      truncated,
      charCount: text.length,
    };
  } catch (err) {
    return { path: docPath, error: `Failed to read ${docPath}: ${String(err)}` };
  }
}

export function grepKbDocs(
  pattern: string,
  options: { scope?: string; maxHits?: number; ignoreCase?: boolean } = {}
): Array<{ path: string; lineNo: number; line: string } | { error: string }> {
  let rx: RegExp;
  try {
    rx = new RegExp(pattern, options.ignoreCase === false ? '' : 'i');
  } catch (err) {
    return [{ error: `Invalid regex pattern: ${String(err)}` }];
  }

  const baseData = path.resolve(DATA_DIR);
  const scopeDir = options.scope ? path.resolve(baseData, options.scope) : baseData;
  if (scopeDir !== baseData && !scopeDir.startsWith(baseData + path.sep)) {
    return [{ error: `Scope outside data/: ${options.scope}` }];
  }
  if (!fs.existsSync(scopeDir)) {
    return [{ error: `Scope does not exist: ${options.scope}` }];
  }

  const maxHits = options.maxHits ?? 25;
  const hits: Array<{ path: string; lineNo: number; line: string }> = [];

  const scanDir = (dir: string): boolean => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (scanDir(full)) return true;
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        const lines = fs.readFileSync(full, 'utf-8').split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if (rx.test(lines[i])) {
            hits.push({
              path: path.relative(REPO_ROOT, full).replace(/\\/g, '/'),
              lineNo: i + 1,
              line: lines[i].trim().slice(0, 280),
            });
            if (hits.length >= maxHits) return true;
          }
        }
      }
    }
    return false;
  };

  scanDir(scopeDir);
  return hits;
}
