import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckSquare,
  Database,
  Download,
  FileSearch,
  Lock,
  Menu,
  Terminal,
  UserCheck,
  X,
} from 'lucide-react';
import { UI_COPY } from './i18n';

const ApprovalCenterView = lazy(() =>
  import('./components/ApprovalCenterView').then((m) => ({ default: m.ApprovalCenterView }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const EvaluationCenterView = lazy(() =>
  import('./components/EvaluationCenterView').then((m) => ({ default: m.EvaluationCenterView }))
);
const InvestigationView = lazy(() =>
  import('./components/InvestigationView').then((m) => ({ default: m.InvestigationView }))
);
const KnowledgeBaseView = lazy(() =>
  import('./components/KnowledgeBaseView').then((m) => ({ default: m.KnowledgeBaseView }))
);
const MemoryView = lazy(() =>
  import('./components/MemoryView').then((m) => ({ default: m.MemoryView }))
);
const WorkspaceView = lazy(() =>
  import('./components/WorkspaceView').then((m) => ({ default: m.WorkspaceView }))
);
import {
  ApprovalRequest,
  AuthStatus,
  DashboardData,
  InvestigationReport,
  LabStatePayload,
  NavScreen,
  OutboxEmail,
  ProviderStatusInfo,
  SupportedLanguage,
  TicketRecord,
} from './types';

export type ReportExportFormat = 'markdown' | 'json' | 'pdf' | 'csv';

function readStoredPref(key: string, fallback: string): string {
  try {
    const val = window.localStorage.getItem(key);
    return val || fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [screen, setScreen] = useState<NavScreen>('workspace');
  const [language, setLanguage] = useState<SupportedLanguage>(() => {
    const stored = readStoredPref('ip_pref_language', 'en');
    return stored === 'kn' ? 'kn' : 'en';
  });
  const [preferredReportFormat, setPreferredReportFormat] = useState<ReportExportFormat>(() => {
    const stored = readStoredPref('ip_pref_report_format', 'markdown');
    return ['markdown', 'json', 'pdf', 'csv'].includes(stored) ? (stored as ReportExportFormat) : 'markdown';
  });
  const [compactTraceView, setCompactTraceView] = useState<boolean>(
    () => readStoredPref('ip_pref_compact_trace', 'false') === 'true'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [labState, setLabState] = useState<LabStatePayload | null>(null);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [investigations, setInvestigations] = useState<InvestigationReport[]>([]);
  const [activeReport, setActiveReport] = useState<InvestigationReport | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [outbox, setOutbox] = useState<OutboxEmail[]>([]);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusInfo | null>(null);
  const [presetRequestDraft, setPresetRequestDraft] = useState<{ prompt: string; ticketId: string } | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [probingProvider, setProbingProvider] = useState<boolean>(false);

  const probeProvider = async () => {
    setProbingProvider(true);
    try {
      const resp = await fetch('/api/provider/status?probe=1', { credentials: 'include' });
      if (resp.ok) {
        setProviderStatus(await resp.json());
      }
    } catch {
      // Handled via providerStatus error state
    } finally {
      setProbingProvider(false);
    }
  };

  const refreshAuth = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/status', { credentials: 'include' });
      if (resp.ok) setAuthStatus(await resp.json());
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to verify reviewer session.');
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setSyncError(null);
    try {
      const [dashRes, labRes, tktRes, invRes, aprRes, authRes, provRes, memRes] = await Promise.all([
        fetch('/api/dashboard', { credentials: 'include' }),
        fetch('/api/lab/state', { credentials: 'include' }),
        fetch('/api/tickets', { credentials: 'include' }),
        fetch('/api/investigations', { credentials: 'include' }),
        fetch('/api/approvals', { credentials: 'include' }),
        fetch('/api/auth/status', { credentials: 'include' }),
        fetch('/api/provider/status', { credentials: 'include' }),
        fetch('/api/memory', { credentials: 'include' }),
      ]);
      if (!dashRes.ok || !labRes.ok || !provRes.ok) {
        setSyncError('Backend API sync partially failed. Verify server health and retry.');
      }
      if (dashRes.ok) setDashboard(await dashRes.json());
      if (labRes.ok) setLabState(await labRes.json());
      if (tktRes.ok) {
        const d = await tktRes.json();
        setTickets(d.tickets || []);
      }
      if (invRes.ok) {
        const d = await invRes.json();
        const list = (d.investigations || []) as InvestigationReport[];
        setInvestigations(list);
        setActiveReport((prev) => {
          if (!prev) return list[0] || null;
          return list.find((item) => item.investigationId === prev.investigationId) || list[0] || prev;
        });
      }
      if (aprRes.ok) {
        const d = await aprRes.json();
        setApprovals(d.approvals || []);
        setOutbox(d.outbox || []);
      }
      if (authRes.ok) {
        setAuthStatus(await authRes.json());
      }
      if (provRes.ok) {
        setProviderStatus(await provRes.json());
      }
      if (memRes.ok) {
        const memData = await memRes.json();
        const prefs = (memData.preferences || {}) as Record<string, string>;
        if (!window.localStorage.getItem('ip_pref_language') && (prefs.preferred_language === 'en' || prefs.preferred_language === 'kn')) {
          setLanguage(prefs.preferred_language);
          window.localStorage.setItem('ip_pref_language', prefs.preferred_language);
        }
        if (prefs.preferred_report_format && ['markdown', 'json', 'pdf', 'csv'].includes(prefs.preferred_report_format)) {
          const fmt = prefs.preferred_report_format as ReportExportFormat;
          setPreferredReportFormat(fmt);
          window.localStorage.setItem('ip_pref_report_format', fmt);
        }
        if (prefs.compact_trace_view === 'true' || prefs.compact_trace_view === 'false') {
          const compact = prefs.compact_trace_view === 'true';
          setCompactTraceView(compact);
          window.localStorage.setItem('ip_pref_compact_trace', prefs.compact_trace_view);
        }
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to connect to IncidentProof API.');
    } finally {
      setIsInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const copy = UI_COPY[language];
  const pendingCount = approvals.filter((a) => a.status === 'pending').length;

  const navItems: Array<{ id: NavScreen; label: string; icon: typeof Activity; count?: number }> = [
    { id: 'dashboard', label: copy.nav.dashboard, icon: Activity },
    { id: 'workspace', label: copy.nav.workspace, icon: Terminal },
    { id: 'investigation', label: copy.nav.investigation, icon: FileSearch },
    { id: 'approvals', label: copy.nav.approvals, icon: CheckSquare, count: pendingCount },
    { id: 'knowledge_base', label: copy.nav.knowledge_base, icon: BookOpen },
    { id: 'evaluation', label: copy.nav.evaluation, icon: BarChart3 },
    { id: 'memory', label: copy.nav.memory, icon: Database },
  ];

  const handleSelectNav = (id: NavScreen) => {
    setScreen(id);
    setMobileMenuOpen(false);
  };

  const handleLanguageChange = (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    try {
      window.localStorage.setItem('ip_pref_language', nextLang);
    } catch {
      // Ignore storage failures
    }
    if (authStatus?.authenticated) {
      fetch('/api/memory/preferences', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'IncidentProof' },
        body: JSON.stringify({ preferredLanguage: nextLang }),
      }).catch(() => {});
    }
  };

  const handlePreferencesSaved = (prefs: {
    preferredReportFormat: ReportExportFormat;
    compactTraceView: boolean;
  }) => {
    setPreferredReportFormat(prefs.preferredReportFormat);
    setCompactTraceView(prefs.compactTraceView);
    try {
      window.localStorage.setItem('ip_pref_report_format', prefs.preferredReportFormat);
      window.localStorage.setItem('ip_pref_compact_trace', prefs.compactTraceView ? 'true' : 'false');
    } catch {
      // Ignore storage failures
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#0F172A]">
        <span className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
          {copy.brand}
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 rounded-lg text-slate-300 hover:bg-slate-800"
          aria-label="Toggle navigation"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'block' : 'hidden'
        } lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-800 bg-[#0F172A] justify-between`}
      >
        <div className="p-5 space-y-6">
          <div className="hidden lg:block pb-4 border-b border-slate-800">
            <div className="text-lg font-bold tracking-tight text-slate-100">{copy.brand}</div>
            <p className="text-xs text-slate-400 mt-1 leading-snug">{copy.tagline}</p>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-sky-500/15 text-sky-300'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-mono tabular-nums text-xs text-amber-400 font-semibold">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-5 border-t border-slate-800 space-y-3">
          {providerStatus && (
            <div className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400 uppercase font-mono">
                  {providerStatus.provider}
                  {providerStatus.provider === 'openrouter' && providerStatus.openrouter?.isFreeModel
                    ? ' · FREE'
                    : providerStatus.isLocal
                    ? ' · LOCAL'
                    : ' · CLOUD'}
                </span>
                <span
                  className={`font-mono font-semibold ${
                    providerStatus.available ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {providerStatus.available ? copy.sidebar.ready : copy.sidebar.unavailable}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-200 truncate" title={providerStatus.model}>
                  {providerStatus.model}
                </span>
                <button
                  type="button"
                  disabled={probingProvider}
                  onClick={probeProvider}
                  className="text-[10px] font-mono text-sky-400 hover:underline disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {probingProvider ? copy.sidebar.checking : copy.sidebar.check}
                </button>
              </div>
              {!providerStatus.available && providerStatus.error && (
                <div className="text-[10px] text-amber-300 leading-snug">{providerStatus.error}</div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => handleSelectNav('approvals')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs hover:border-slate-700 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate text-slate-300">
              {authStatus?.authenticated ? (
                <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate">
                {authStatus?.authenticated && authStatus.reviewer
                  ? authStatus.reviewer.name
                  : copy.sidebar.reviewerSignIn}
              </span>
            </span>
            <span className={authStatus?.authenticated ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
              {authStatus?.authenticated ? copy.sidebar.active : copy.sidebar.locked}
            </span>
          </button>

          <div className="text-xs text-slate-400">{copy.sidebar.interfaceLanguage}</div>
          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => handleLanguageChange('en')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                language === 'en' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => handleLanguageChange('kn')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                language === 'kn' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              ಕನ್ನಡ
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              try {
                const resp = await fetch('/api/export-zip', { credentials: 'include' });
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const blob = await resp.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'incidentproof-ai.zip';
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              } catch (err) {
                setSyncError(err instanceof Error ? `ZIP download failed: ${err.message}` : 'ZIP download failed.');
              }
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{copy.sidebar.downloadZip}</span>
          </button>
          <div className="text-[11px] text-slate-500 font-mono">
            {copy.sidebar.corpus}
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 p-5 sm:p-8 lg:p-10 max-w-7xl mx-auto w-full">
        {syncError && (
          <div className="mb-5 px-4 py-2.5 rounded-lg border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200 flex items-center justify-between gap-3">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={refreshAll}
              className="px-2.5 py-1 rounded border border-rose-400/40 text-rose-100 hover:bg-rose-900/40 cursor-pointer shrink-0"
            >
              Retry Sync
            </button>
          </div>
        )}
        {isInitialLoading && !dashboard && !labState ? (
          <div className="py-16 text-center text-sm font-mono text-slate-400">
            Loading IncidentProof AI telemetry, knowledge index, and provider status...
          </div>
        ) : null}
        <Suspense
          fallback={
            <div className="py-12 text-center text-xs font-mono text-slate-400">
              Loading view...
            </div>
          }
        >
          {screen === 'dashboard' && (
            <DashboardView
              data={dashboard}
              labState={labState}
              investigations={investigations}
              language={language}
              onRefreshAll={refreshAll}
              onNavigate={setScreen}
              onSelectInvestigation={(inv) => setActiveReport(inv)}
              onLaunchScenarioInConsole={(prompt, ticketId) => {
                setPresetRequestDraft({ prompt, ticketId });
                setScreen('workspace');
              }}
            />
          )}

          {screen === 'workspace' && (
            <WorkspaceView
              tickets={tickets}
              labState={labState}
              providerStatus={providerStatus}
              presetDraft={presetRequestDraft}
              language={language}
              compactTraceView={compactTraceView}
              onClearPresetDraft={() => setPresetRequestDraft(null)}
              onRefreshAll={refreshAll}
              onInvestigationComplete={(report) => setActiveReport(report)}
              onNavigate={setScreen}
            />
          )}

          {screen === 'investigation' && (
            <InvestigationView
              report={activeReport}
              allReports={investigations}
              labState={labState}
              approvals={approvals}
              language={language}
              preferredReportFormat={preferredReportFormat}
              compactTraceView={compactTraceView}
              onSelectReport={(r) => setActiveReport(r)}
              onNavigate={setScreen}
            />
          )}

          {screen === 'approvals' && (
            <ApprovalCenterView
              approvals={approvals}
              outbox={outbox}
              authStatus={authStatus}
              language={language}
              onRefresh={refreshAll}
              onAuthChange={refreshAuth}
            />
          )}

          {screen === 'knowledge_base' && <KnowledgeBaseView language={language} />}

          {screen === 'evaluation' && <EvaluationCenterView language={language} providerStatus={providerStatus} />}

          {screen === 'memory' && (
            <MemoryView
              language={language}
              preferredReportFormat={preferredReportFormat}
              compactTraceView={compactTraceView}
              onLanguageChange={handleLanguageChange}
              onPreferencesSaved={handlePreferencesSaved}
              onRefreshDashboard={refreshAll}
              onNavigate={setScreen}
            />
          )}
        </Suspense>
      </main>
    </div>
  );
}
