import React, { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, Search } from 'lucide-react';
import { UI_COPY } from '../i18n';
import { KbHit, RetrievalAnalysis, SupportedLanguage } from '../types';

interface Props {
  language: SupportedLanguage;
}

export const KnowledgeBaseView: React.FC<Props> = ({ language }) => {
  const copy = UI_COPY[language];
  const [query, setQuery] = useState<string>('');
  const [company, setCompany] = useState<string>('all');
  const [stats, setStats] = useState<Array<{ company: string; docs: number; chunks: number }>>([]);
  const [hits, setHits] = useState<KbHit[]>([]);
  const [analysis, setAnalysis] = useState<RetrievalAnalysis | null>(null);
  const [pathToTickets, setPathToTickets] = useState<Record<string, string[]>>({});
  const [activeDoc, setActiveDoc] = useState<{ path: string; body: string } | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const fetchKb = async (searchQ = query, comp = company) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQ.trim()) params.set('q', searchQ.trim());
      if (comp !== 'all') params.set('company', comp);
      const resp = await fetch(`/api/kb?${params.toString()}`, { credentials: 'include' });
      const data = await resp.json();
      setStats(data.stats || []);
      setHits(data.hits || []);
      setAnalysis(data.analysis || null);
      setPathToTickets(data.pathToTickets || {});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchKb('', 'all');
  }, []);

  const openArticle = async (path: string) => {
    const resp = await fetch(`/api/kb/read?path=${encodeURIComponent(path)}`, { credentials: 'include' });
    const data = await resp.json();
    if (data.body) {
      setActiveDoc({ path: data.path, body: data.body });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchKb(query, company);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800 pb-5">
        <div>
          <p className="text-xs text-slate-400">
            Hybrid Retrieval Engine · SQLite FTS5 BM25 + TF-IDF Cosine + RRF across SRE Runbooks & KB
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100 mt-1">{copy.nav.knowledge_base}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-300">
          {stats.map((s) => (
            <span key={s.company}>
              {s.company}: {s.docs} docs ({s.chunks} chunks)
            </span>
          ))}
        </div>
      </div>

      {/* Search Form */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search SRE runbooks & KB (e.g. 'PAYMENT_GATEWAY_MODE', 'blocking lock', 'JWKS kid', 'wrong login page')..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#0F172A] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
        </div>
        <select
          value={company}
          onChange={(e) => {
            setCompany(e.target.value);
            fetchKb(query, e.target.value);
          }}
          className="px-3.5 py-2.5 text-sm bg-[#0F172A] border border-slate-800 rounded-lg text-slate-200"
        >
          <option value="all">All Domains</option>
          <option value="PlatformSRE">PlatformSRE Runbooks</option>
          <option value="HackerRank">HackerRank</option>
          <option value="Claude">Claude</option>
          <option value="Visa">Visa</option>
        </select>
        <button
          type="submit"
          className="px-5 py-2.5 text-sm font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
        >
          {copy.actions.searchKb}
        </button>
      </form>

      {analysis && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
            analysis.hasContradictoryEvidence
              ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
              : 'border-slate-800 bg-[#0F172A] text-slate-300'
          }`}
        >
          <span>{analysis.contradictionNotes}</span>
          <span className="font-mono text-slate-400">
            Strength: {analysis.evidenceStrength} · Unique Articles: {analysis.deduplicatedCount} (collapsed{' '}
            {analysis.collapsedDuplicates} dup chunks)
          </span>
        </div>
      )}

      {/* Split Grid: Hits List + Document Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-3 max-h-[680px] overflow-y-auto">
          <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-2.5">
            <span>{loading ? 'Searching hybrid index...' : `${hits.length} document(s)`}</span>
            <span>Click a runbook or article to inspect source</span>
          </div>

          <div className="divide-y divide-slate-800/70">
            {hits.map((h) => {
              const linkedTickets = pathToTickets[h.path] || [];
              return (
                <div
                  key={h.chunkId}
                  onClick={() => openArticle(h.path)}
                  className={`py-3.5 px-2 -mx-2 rounded cursor-pointer transition-colors hover:bg-slate-800/40 ${
                    activeDoc?.path === h.path ? 'bg-slate-800/50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-sky-400 font-medium">
                      {h.company} · {h.productArea}
                    </span>
                    {query.trim() && (
                      <span className="font-mono tabular-nums text-slate-400">
                        RRF {h.score.toFixed(4)}
                        {h.bm25Rank ? ` · BM25 #${h.bm25Rank}` : ''}
                        {h.vectorRank ? ` · Vec #${h.vectorRank}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-100 mt-1">{h.title}</div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">{h.path}</div>
                  {h.snippet && <p className="text-xs text-slate-400 mt-1.5 line-clamp-2">{h.snippet}</p>}
                  {linkedTickets.length > 0 && (
                    <div className="text-[11px] text-emerald-400 font-mono mt-1.5">
                      Cited by incidents: {linkedTickets.join(', ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Full Article Reader */}
        <div className="lg:col-span-6 bg-[#0F172A] border border-slate-800 rounded-lg p-5 max-h-[680px] overflow-y-auto">
          {!activeDoc ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
              <BookOpen className="w-6 h-6 text-slate-500" />
              <p className="text-sm">Select any runbook or knowledge-base article on the left to inspect its full Markdown source.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <span className="text-xs font-mono text-sky-400 break-all">{activeDoc.path}</span>
                {hits.find((h) => h.path === activeDoc.path)?.sourceUrl && (
                  <a
                    href={hits.find((h) => h.path === activeDoc.path)?.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline shrink-0"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <pre className="text-xs font-sans text-slate-300 whitespace-pre-wrap leading-relaxed">
                {activeDoc.body}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
