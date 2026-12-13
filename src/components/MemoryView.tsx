import React, { useEffect, useState } from 'react';
import { Info, Trash2 } from 'lucide-react';
import { ReportExportFormat } from '../App';
import { UI_COPY } from '../i18n';
import { MemoryEntry, NavScreen, SupportedLanguage } from '../types';
import { formatQualitativeConfidence } from '../utils/exportReport';

interface Props {
  language: SupportedLanguage;
  preferredReportFormat: ReportExportFormat;
  compactTraceView: boolean;
  onLanguageChange: (lang: SupportedLanguage) => void;
  onPreferencesSaved?: (prefs: { preferredReportFormat: ReportExportFormat; compactTraceView: boolean }) => void;
  onRefreshDashboard: () => Promise<void>;
  onNavigate?: (screen: NavScreen) => void;
}

export const MemoryView: React.FC<Props> = ({
  language,
  preferredReportFormat,
  compactTraceView,
  onLanguageChange,
  onPreferencesSaved,
  onRefreshDashboard,
  onNavigate,
}) => {
  const copy = UI_COPY[language];
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [baselineMinutes, setBaselineMinutes] = useState<number>(28);
  const [responseTone, setResponseTone] = useState<string>('concise_enterprise');
  const [reportFormat, setReportFormat] = useState<ReportExportFormat>(preferredReportFormat);
  const [compactTrace, setCompactTrace] = useState<boolean>(compactTraceView);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    setReportFormat(preferredReportFormat);
  }, [preferredReportFormat]);

  useEffect(() => {
    setCompactTrace(compactTraceView);
  }, [compactTraceView]);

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
    if (
      data.preferences?.preferred_report_format &&
      ['markdown', 'json', 'pdf', 'csv'].includes(data.preferences.preferred_report_format)
    ) {
      setReportFormat(data.preferences.preferred_report_format as ReportExportFormat);
    }
    if (data.preferences?.compact_trace_view === 'true' || data.preferences?.compact_trace_view === 'false') {
      setCompactTrace(data.preferences.compact_trace_view === 'true');
    }
  };

  useEffect(() => {
    loadMemory();
  }, []);

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    setErrorNotice(null);
    // Always persist UI preferences in browser storage immediately
    onPreferencesSaved?.({ preferredReportFormat: reportFormat, compactTraceView: compactTrace });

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
        preferredReportFormat: reportFormat,
        compactTraceView: compactTrace,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setErrorNotice(
        data.error
          ? `${data.error} (${language === 'kn' ? 'ಸ್ಥಳೀಯ ಬ್ರೌಸರ್ ಆದ್ಯತೆಗಳು ಉಳಿಸಲಾಗಿದೆ' : 'Browser export/compact preferences saved locally'})`
          : 'Reviewer sign-in required to persist preferences to SQLite.'
      );
      return;
    }
    await onRefreshDashboard();
    setSavedNotice(copy.memory.preferencesSaved);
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
    setSavedNotice(copy.memory.memoryCleared);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-5">
        <p className="text-xs text-slate-400">{copy.memory.subtitle}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100 mt-1">{copy.nav.memory}</h1>
      </div>

      {/* Explicit Memory Separation Notice */}
      <div className="px-4 py-3 rounded-lg border border-slate-800 bg-[#0F172A] text-xs text-slate-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-100">{copy.memory.separationTitle}: </span>
          {copy.memory.separationBody}
        </div>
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
              {copy.sidebar.reviewerSignIn}
            </button>
          )}
        </div>
      )}

      {/* Configurable Preferences */}
      <form onSubmit={savePreferences} className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-100">{copy.memory.prefsTitle}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              {copy.memory.baselineMinutes}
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
            <label className="block text-xs font-medium text-slate-400 mb-1.5">{copy.sidebar.interfaceLanguage}</label>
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
            <label className="block text-xs font-medium text-slate-400 mb-1.5">{copy.memory.draftTone}</label>
            <select
              value={responseTone}
              onChange={(e) => setResponseTone(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
            >
              <option value="concise_enterprise">Concise Enterprise SRE</option>
              <option value="detailed_step_by_step">Detailed Postmortem Step-by-Step</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">{copy.memory.preferredFormat}</label>
            <select
              value={reportFormat}
              onChange={(e) => setReportFormat(e.target.value as ReportExportFormat)}
              className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
            >
              <option value="markdown">Markdown (.md)</option>
              <option value="pdf">PDF (.pdf)</option>
              <option value="json">JSON (.json)</option>
              <option value="csv">CSV (.csv)</option>
            </select>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={compactTrace}
            onChange={(e) => setCompactTrace(e.target.checked)}
            className="mt-0.5 rounded border-slate-700 bg-slate-950 text-sky-500"
          />
          <span>
            <span className="font-medium text-slate-200">{copy.memory.compactTrace}</span>
            <span className="block text-slate-400">{copy.memory.compactTraceDesc}</span>
          </span>
        </label>

        <button
          type="submit"
          className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
        >
          {copy.memory.savePreferences}
        </button>
      </form>

      {/* Stored Memory Entries */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {copy.memory.storedMemory} ({entries.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {language === 'kn'
                ? 'ಮಾನವ-ಅನುಮೋದಿತ ಮತ್ತು ಪರಿಶೀಲಿತ ಪರಿಹಾರ ಮಾದರಿಗಳು (VERIFIED RESOLVED) ಮಾತ್ರ ಭವಿಷ್ಯದ ತನಿಖೆಗಳಿಗೆ ಮಾರ್ಗದರ್ಶನ ನೀಡುತ್ತವೆ.'
                : 'Strict Verified-Memory Policy: ONLY patterns labeled VERIFIED RESOLVED (human-approved + post-fix verified) guide future agent runs. Failed or unverified patterns are excluded from agent context.'}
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
          <p className="text-sm text-slate-400">
            {language === 'kn'
              ? 'ಇನ್ನೂ ಯಾವುದೇ ಪರಿಶೀಲಿತ ಪರಿಹಾರ ಮೆಮೊರಿ ನಮೂದುಗಳನ್ನು ಸಂಗ್ರಹಿಸಲಾಗಿಲ್ಲ.'
              : 'No verified remediation memory entries stored yet.'}
          </p>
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
