import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { UI_COPY } from '../i18n';
import { MemoryEntry, NavScreen, SupportedLanguage } from '../types';
import { formatQualitativeConfidence } from '../utils/exportReport';

interface Props {
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  onRefreshDashboard: () => Promise<void>;
  onNavigate?: (screen: NavScreen) => void;
}

export const MemoryView: React.FC<Props> = ({ language, onLanguageChange, onRefreshDashboard, onNavigate }) => {
  const copy = UI_COPY[language];
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [baselineMinutes, setBaselineMinutes] = useState<number>(28);
  const [responseTone, setResponseTone] = useState<string>('concise_enterprise');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const loadMemory = async () => {
    const resp = await fetch('/api/memory', { credentials: 'include' });
    const data = await resp.json();
    setEntries(data.entries || []);
    if (data.preferences?.manual_baseline_minutes) {
      setBaselineMinutes(Number(data.preferences.manual_baseline_minutes));
    }
    if (data.preferences?.response_tone) {
      setResponseTone(data.preferences.response_tone);
    }
  };

  useEffect(() => {
    loadMemory();
  }, []);

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    setErrorNotice(null);
    const resp = await fetch('/api/memory/preferences', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'IncidentProof',
      },
      body: JSON.stringify({
        manualBaselineMinutes: baselineMinutes,
        preferredLanguage: language,
        responseTone,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setErrorNotice(data.error || 'Reviewer sign-in required to modify preferences.');
      return;
    }
    await onRefreshDashboard();
    setSavedNotice('Preferences saved to SQLite session store.');
  };

  const clearMemory = async () => {
    setSavedNotice(null);
    setErrorNotice(null);
    const resp = await fetch('/api/memory', {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'X-Requested-With': 'IncidentProof' },
    });
    const data = await resp.json();
    if (!resp.ok) {
      setErrorNotice(data.error || 'Reviewer sign-in required to clear session memory.');
      return;
    }
    setEntries([]);
    setSavedNotice('Stored investigation memory cleared.');
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-5">
        <p className="text-xs text-slate-400">
          Session Persistence · Human-Verified Patterns vs Unverified AI Findings
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100 mt-1">{copy.nav.memory}</h1>
      </div>

      {savedNotice && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-950/30 text-xs text-emerald-300">
          {savedNotice}
        </div>
      )}

      {errorNotice && (
        <div className="px-4 py-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 text-xs text-amber-200 flex items-center justify-between gap-3">
          <span>{errorNotice}</span>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="text-sky-400 hover:underline font-medium shrink-0 cursor-pointer"
            >
              Sign in via Remediation & Approvals
            </button>
          )}
        </div>
      )}

      {/* Configurable Preferences */}
      <form onSubmit={savePreferences} className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-100">SRE Baseline & Incident Report Preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Baseline Manual Incident Triage (Minutes / Incident)
            </label>
            <input
              type="number"
              min={1}
              max={180}
              value={baselineMinutes}
              onChange={(e) => setBaselineMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Interface Language</label>
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value as SupportedLanguage)}
              className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
            >
              <option value="en">English</option>
              <option value="kn">ಕನ್ನಡ (Kannada)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Draft Summary Style</label>
            <select
              value={responseTone}
              onChange={(e) => setResponseTone(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
            >
              <option value="concise_enterprise">Concise Enterprise SRE</option>
              <option value="detailed_step_by_step">Detailed Postmortem Step-by-Step</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
        >
          Save Preferences
        </button>
      </form>

      {/* Stored Memory Entries */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Stored Investigation Memory ({entries.length})</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Strict Verified-Memory Policy: ONLY patterns labeled VERIFIED RESOLVED (human-approved + post-fix verified) guide future agent runs. Failed or unverified patterns are excluded from agent context.
            </p>
          </div>
          <button
            type="button"
            onClick={clearMemory}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-500/40 bg-rose-950/30 text-rose-300 hover:bg-rose-950/60 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{copy.actions.clearMemory}</span>
          </button>
        </div>

        {entries.length === 0 ? (
          <p className="text-sm text-slate-400">No verified remediation memory entries stored yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Incident</th>
                  <th className="py-2 pr-3 font-medium">Domain / Service</th>
                  <th className="py-2 pr-3 font-medium">Pattern Summary</th>
                  <th className="py-2 pr-3 font-medium">Outcome & Verification State</th>
                  <th className="py-2 text-right font-medium">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {entries.map((m) => {
                  const isVerified = m.outcomeStatus === 'verified_resolved' || (m.verifiedByHuman && m.memoryType === 'resolved_pattern');
                  return (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3 font-mono text-sky-400 whitespace-nowrap">{m.ticketId}</td>
                      <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                        {m.company} · {m.productArea}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300 max-w-md">{m.patternSummary}</td>
                      <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                        <span className={isVerified ? 'text-emerald-400' : 'text-amber-400'}>
                          {isVerified ? 'VERIFIED RESOLVED' : 'UNVERIFIED (EXCLUDED)'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-300">
                        {formatQualitativeConfidence(m.confidence).band}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
