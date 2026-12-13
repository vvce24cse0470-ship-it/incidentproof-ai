import { SupportedLanguage } from './types';

export interface UiCopyShape {
  brand: string;
  tagline: string;
  nav: {
    dashboard: string;
    workspace: string;
    investigation: string;
    approvals: string;
    knowledge_base: string;
    evaluation: string;
    memory: string;
  };
  sidebar: {
    interfaceLanguage: string;
    reviewerSignIn: string;
    active: string;
    locked: string;
    downloadZip: string;
    check: string;
    checking: string;
    ready: string;
    unavailable: string;
    corpus: string;
  };
  metrics: {
    totalTickets: string;
    investigated: string;
    resolved: string;
    humanReview: string;
    avgMeasuredTime: string;
    estTimeSaved: string;
    confidenceDist: string;
    recentActivity: string;
  };
  dashboard: {
    subtitlePrefix: string;
    restoreHealthy: string;
    openConsole: string;
    liveServiceHealth: string;
    injectionLabTitle: string;
    probeHttp: string;
    triggerFailure: string;
    triggerInvestigate: string;
    recentInvestigations: string;
  };
  workspace: {
    title: string;
    subtitle: string;
    requestPlaceholder: string;
    runAgent: string;
    running: string;
    selectTicket: string;
    uploadCsv: string;
    executionPlan: string;
    liveTimeline: string;
    allowWeb: string;
    simulateFailure: string;
    outputLanguage: string;
    requestLabel: string;
    scenariosLabel: string;
  };
  report: {
    timelineTitle: string;
    timelineEmpty: string;
    preconditions: string;
    verificationSteps: string;
    humanApprovalReq: string;
    yesRequired: string;
    noNotRequired: string;
    observedFacts: string;
    inferences: string;
    unverifiedHypotheses: string;
    missingEvidenceRisks: string;
    whatHappenedSection: string;
    likelyCause: string;
    recommendedRemediation: string;
    proposedRemediation: string;
    qualityVerification: string;
    evidenceExplorer: string;
    similarIncidents: string;
    affectedServices: string;
    severity: string;
    confidenceBand: string;
    openApprovalsGate: string;
    competingHypotheses: string;
    evidenceGraph: string;
  };
  approvals: {
    subtitle: string;
    pendingQueue: string;
    auditHistory: string;
    localOutbox: string;
    consequences: string;
    reviewerSetupTitle: string;
    reviewerSignInTitle: string;
    signOut: string;
    rollback: string;
    verifyGateBtn: string;
    emptyQueue: string;
  };
  evaluation: {
    subtitle: string;
    runningEval: string;
    runDeterministic: string;
    runQuick: string;
    runMocked: string;
    mockedBanner: string;
    adversarialTitle: string;
    adversarialRunAll: string;
    scenarioBreakdown: string;
  };
  kb: {
    subtitle: string;
    searchPlaceholder: string;
    allDomains: string;
    selectArticlePrompt: string;
  };
  memory: {
    subtitle: string;
    prefsTitle: string;
    baselineMinutes: string;
    draftTone: string;
    preferredFormat: string;
    compactTrace: string;
    compactTraceDesc: string;
    savePreferences: string;
    preferencesSaved: string;
    memoryCleared: string;
    storedMemory: string;
    separationTitle: string;
    separationBody: string;
  };
  actions: {
    approve: string;
    reject: string;
    downloadPdf: string;
    downloadCsv: string;
    downloadJson: string;
    downloadMarkdown: string;
    runEval: string;
    clearMemory: string;
    searchKb: string;
  };
}

export const UI_COPY: Record<SupportedLanguage, UiCopyShape> = {
  en: {
    brand: 'IncidentProof AI',
    tagline: 'Autonomous Root-Cause Investigation & Safe Remediation Agent.',
    nav: {
      dashboard: 'Incident Lab & Overview',
      workspace: 'Investigation Console',
      investigation: 'Evidence & Root Cause',
      approvals: 'Remediation & Approvals',
      knowledge_base: 'Runbooks & KB',
      evaluation: 'SRE Benchmark Suite',
      memory: 'Memory & Settings',
    },
    sidebar: {
      interfaceLanguage: 'Interface Language',
      reviewerSignIn: 'SRE Reviewer Sign In',
      active: 'ACTIVE',
      locked: 'LOCKED',
      downloadZip: 'Download Project ZIP',
      check: 'Check',
      checking: 'Checking...',
      ready: 'READY',
      unavailable: 'UNAVAILABLE',
      corpus: 'Corpus: PlatformSRE · HackerRank · Claude · Visa',
    },
    metrics: {
      totalTickets: 'Incidents & Tickets',
      investigated: 'Cases Investigated',
      resolved: 'Verified Resolved',
      humanReview: 'Pending SRE Gate',
      avgMeasuredTime: 'Avg Agent Time (Measured)',
      estTimeSaved: 'Est. Time Saved (vs Manual SRE)',
      confidenceDist: 'Root-Cause Confidence Distribution',
      recentActivity: 'Immutable Execution & Approval Audit Log',
    },
    dashboard: {
      subtitlePrefix: 'Controlled Synthetic Incident Lab · Illustrative Configurable Baseline',
      restoreHealthy: 'Restore Healthy Baseline',
      openConsole: 'Open Investigation Console',
      liveServiceHealth: 'Live Incident Lab Service Health',
      injectionLabTitle: 'Controlled Failure Injection Lab',
      probeHttp: 'Probe HTTP',
      triggerFailure: 'Trigger Failure',
      triggerInvestigate: 'Trigger & Investigate',
      recentInvestigations: 'Recent Incident & Support Investigations',
    },
    workspace: {
      title: 'Autonomous Incident Investigation Console',
      subtitle:
        'Describe a production failure or select a ticket/scenario. The agent dynamically selects tools, builds an Evidence Graph, dry-runs fixes, and pauses for approval.',
      requestPlaceholder:
        'Our payment API started returning 500 errors after the latest deployment. Investigate the cause, identify affected services and recommend a safe fix.',
      runAgent: 'Start Investigation',
      running: 'Investigating...',
      selectTicket: 'Target Incident / Ticket Context',
      uploadCsv: 'Import Incidents CSV',
      executionPlan: 'Dynamic Investigation Plan',
      liveTimeline: 'Live Tool Execution Timeline',
      allowWeb: 'Allow External Web Search Fallback',
      simulateFailure: 'Fault Simulation',
      outputLanguage: 'Output Language',
      requestLabel: 'Natural-Language Investigation Request',
      scenariosLabel: 'Scenarios:',
    },
    report: {
      timelineTitle: 'Observation & Tool Execution Timeline',
      timelineEmpty: 'No tool executions recorded for this run.',
      preconditions: 'Preconditions',
      verificationSteps: 'Post-Fix Verification Steps',
      humanApprovalReq: 'Human Approval Required',
      yesRequired: 'Yes (SRE Gate Enforced)',
      noNotRequired: 'No',
      observedFacts: '1. Observed Facts',
      inferences: '2. Inferences',
      unverifiedHypotheses: '3. Unverified Hypotheses',
      missingEvidenceRisks: '4. Missing Evidence & Risks',
      whatHappenedSection: 'What Happened & Primary Root Cause',
      likelyCause: 'Confirmed / Primary Likely Cause',
      recommendedRemediation: 'Recommended Remediation Summary',
      proposedRemediation: 'Proposed Safe Remediation & Sandbox Dry-Run',
      qualityVerification: 'Quality & Grounding Verification',
      evidenceExplorer: 'Evidence Explorer',
      similarIncidents: 'Similar / Prior Incidents',
      affectedServices: 'Affected Services',
      severity: 'Severity',
      confidenceBand: 'Qualitative Confidence',
      openApprovalsGate: 'Open Remediation & Approvals Gate',
      competingHypotheses: 'Ranked Root-Cause Hypotheses',
      evidenceGraph: 'Interactive Evidence Graph',
    },
    approvals: {
      subtitle: 'Authenticated SRE Approval Gate · Idempotent Execution · Pre-Change Snapshots & Live Post-Checks',
      pendingQueue: 'Pending Approval Queue',
      auditHistory: 'Execution & Post-Verification Audit History',
      localOutbox: 'Local Incident Communication Outbox',
      consequences: 'Consequences & Blast Radius:',
      reviewerSetupTitle: 'First-Run SRE Reviewer Setup (Required to Apply Remediation or Rollback)',
      reviewerSignInTitle: 'SRE Reviewer Sign-In Required',
      signOut: 'Sign Out',
      rollback: 'Rollback',
      verifyGateBtn: 'Verify Security Gate Rejects Anonymous Execution',
      emptyQueue: 'No pending remediation or response actions queued. Run an investigation in the Investigation Console.',
    },
    evaluation: {
      subtitle: '13-Scenario SRE Benchmark Suite · Live Incident Lab + Active AI Provider Execution (Measured Honest Metrics)',
      runningEval: 'Running SRE Benchmark...',
      runDeterministic: 'Run Deterministic Safety Check (3)',
      runQuick: 'Run Quick 4-Case Check',
      runMocked: 'Run Mocked OpenRouter Check (13)',
      mockedBanner:
        'Mocked OpenRouter HTTP Harness — Real Lab tools, sandbox dry-run, HTTP approval gates, post-fix checks & snapshot rollback executed cleanly via a local loopback mock OpenAI server (NOT live upstream LLM inference).',
      adversarialTitle: 'Adversarial Judge Mode (Scenarios A–E)',
      adversarialRunAll: 'Run All Adversarial Scenarios (A–E)',
      scenarioBreakdown: 'Scenario Breakdown',
    },
    kb: {
      subtitle: 'Hybrid Retrieval Engine · SQLite FTS5 BM25 + TF-IDF Cosine + RRF across SRE Runbooks & KB',
      searchPlaceholder:
        "Search SRE runbooks & KB (e.g. 'PAYMENT_GATEWAY_MODE', 'blocking lock', 'JWKS kid', 'wrong login page')...",
      allDomains: 'All Domains',
      selectArticlePrompt: 'Select any runbook or knowledge-base article on the left to inspect its full Markdown source.',
    },
    memory: {
      subtitle: 'Session Persistence · Human-Verified Patterns vs Preferences & Immutable Audit Logs',
      prefsTitle: 'SRE Baseline & Incident Report Preferences',
      baselineMinutes: 'Baseline Manual Incident Triage (Minutes / Incident)',
      draftTone: 'Draft Summary Style',
      preferredFormat: 'Preferred Export Format',
      compactTrace: 'Compact Tool Trace View',
      compactTraceDesc: 'Collapse secondary raw args/next-step details in live & report timelines by default',
      savePreferences: 'Save Preferences',
      preferencesSaved: 'Preferences saved to SQLite session store and synced to browser.',
      memoryCleared: 'Stored investigation memory cleared.',
      storedMemory: 'Stored Investigation Memory',
      separationTitle: 'Session Memory vs. Audit Log Boundary',
      separationBody:
        'UI preferences (language, export format, compact timeline) and verified incident patterns (resolved_pattern) live here and can be reset; immutable security/execution audit logs remain separate in the Audit Log.',
    },
    actions: {
      approve: 'Approve, Execute & Verify',
      reject: 'Reject Remediation',
      downloadPdf: 'Export PDF',
      downloadCsv: 'Export CSV',
      downloadJson: 'Export JSON',
      downloadMarkdown: 'Export Markdown',
      runEval: 'Run 13-Scenario SRE Benchmark',
      clearMemory: 'Clear Session Memory',
      searchKb: 'Search Runbooks & KB',
    },
  },
  kn: {
    brand: 'IncidentProof AI',
    tagline: 'ಸ್ವಾಯತ್ತ ಮೂಲ ಕಾರಣ ತನಿಖೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಪರಿಹಾರ ಏಜೆಂಟ್.',
    nav: {
      dashboard: 'ಇನ್ಸಿಡೆಂಟ್ ಲ್ಯಾಬ್ ಮತ್ತು ಅವಲೋಕನ',
      workspace: 'ತನಿಖಾ ಕಾರ್ಯಕ್ಷೇತ್ರ',
      investigation: 'ಸಾಕ್ಷ್ಯ ಮತ್ತು ಮೂಲ ಕಾರಣ',
      approvals: 'ಪರಿಹಾರ ಮತ್ತು ಅನುಮೋದನೆ',
      knowledge_base: 'ರನ್‌ಬುಕ್‌ಗಳು ಮತ್ತು KB',
      evaluation: 'SRE ಮೌಲ್ಯಮಾಪನ',
      memory: 'ಮೆಮೊರಿ ಮತ್ತು ಸೆಟ್ಟಿಂಗ್ಸ್',
    },
    sidebar: {
      interfaceLanguage: 'ಇಂಟರ್ಫೇಸ್ ಭಾಷೆ',
      reviewerSignIn: 'SRE ವಿಮರ್ಶಕರ ಸೈನ್ ಇನ್',
      active: 'ಸಕ್ರಿಯ',
      locked: 'ಲಾಕ್ ಆಗಿದೆ',
      downloadZip: 'ಪ್ರಾಜೆಕ್ಟ್ ZIP ಡೌನ್‌ಲೋಡ್',
      check: 'ಪರೀಕ್ಷಿಸಿ',
      checking: 'ಪರೀಕ್ಷಿಸಲಾಗುತ್ತಿದೆ...',
      ready: 'ಸಿದ್ಧ',
      unavailable: 'ಲಭ್ಯವಿಲ್ಲ',
      corpus: 'ಸಂಗ್ರಹ: PlatformSRE · HackerRank · Claude · Visa',
    },
    metrics: {
      totalTickets: 'ಒಟ್ಟು ಘಟನೆಗಳು',
      investigated: 'ತನಿಖೆ ಮಾಡಿದ ಪ್ರಕರಣಗಳು',
      resolved: 'ಪರಿಶೀಲಿತ ಪರಿಹಾರಗಳು',
      humanReview: 'ಮಾನವ ಅನುಮೋದನೆ ಬಾಕಿ',
      avgMeasuredTime: 'ಸರಾಸರಿ ಏಜೆಂಟ್ ಸಮಯ (ಅಳೆದ)',
      estTimeSaved: 'ಅಂದಾಜು ಉಳಿಸಿದ ಸಮಯ',
      confidenceDist: 'ವಿಶ್ವಾಸಾರ್ಹತೆ ವಿತರಣೆ',
      recentActivity: 'ಇತ್ತೀಚಿನ ಆಡಿಟ್ ಚಟುವಟಿಕೆಗಳು',
    },
    dashboard: {
      subtitlePrefix: 'ನಿಯಂತ್ರಿತ ಸಿಂಥೆಟಿಕ್ ಇನ್ಸಿಡೆಂಟ್ ಲ್ಯಾಬ್ · ಮಾನದಂಡದ ಸಮಯ',
      restoreHealthy: 'ಆರೋಗ್ಯಕರ ಸ್ಥಿತಿ ಮರುಸ್ಥಾಪಿಸಿ',
      openConsole: 'ತನಿಖಾ ಕಾರ್ಯಕ್ಷೇತ್ರ ತೆರೆಯಿರಿ',
      liveServiceHealth: 'ಲೈವ್ ಸೇವೆಗಳ ಆರೋಗ್ಯ ಸ್ಥಿತಿ',
      injectionLabTitle: 'ನಿಯಂತ್ರಿತ ದೋಷ ಸಿಮ್ಯುಲೇಶನ್ ಲ್ಯಾಬ್',
      probeHttp: 'HTTP ಪರಿಶೀಲಿಸಿ',
      triggerFailure: 'ದೋಷ ಸೃಷ್ಟಿಸಿ',
      triggerInvestigate: 'ದೋಷ ಸೃಷ್ಟಿಸಿ ಮತ್ತು ತನಿಖೆ ನಡೆಸಿ',
      recentInvestigations: 'ಇತ್ತೀಚಿನ ಘಟನೆ ತನಿಖೆಗಳು',
    },
    workspace: {
      title: 'ಸ್ವಾಯತ್ತ ಘಟನೆ ತನಿಖಾ ಕಾರ್ಯಕ್ಷೇತ್ರ',
      subtitle:
        'ಉತ್ಪಾದನಾ ದೋಷವನ್ನು ವಿವರಿಸಿ ಅಥವಾ ಸನ್ನಿವೇಶವನ್ನು ಆಯ್ಕೆಮಾಡಿ; ಏಜೆಂಟ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಾಕ್ಷ್ಯವನ್ನು ಸಂಗ್ರಹಿಸಿ ಸುರಕ್ಷಿತ ಪರಿಹಾರ ಸಿದ್ಧಪಡಿಸುತ್ತದೆ.',
      requestPlaceholder:
        'ನಮ್ಮ payment API ಇತ್ತೀಚಿನ ಡಿಪ್ಲಾಯ್‌ಮೆಂಟ್ ನಂತರ 500 ದೋಷಗಳನ್ನು ನೀಡುತ್ತಿದೆ. ಮೂಲ ಕಾರಣವನ್ನು ತನಿಖೆ ಮಾಡಿ ಮತ್ತು ಸುರಕ್ಷಿತ ಪರಿಹಾರವನ್ನು ಶಿಫಾರಸು ಮಾಡಿ.',
      runAgent: 'ತನಿಖೆ ಪ್ರಾರಂಭಿಸಿ',
      running: 'ತನಿಖೆ ನಡೆಯುತ್ತಿದೆ...',
      selectTicket: 'ಘಟನೆ / ಟಿಕೆಟ್ ಆಯ್ಕೆ',
      uploadCsv: 'CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
      executionPlan: 'ತನಿಖಾ ಕಾರ್ಯಯೋಜನೆ',
      liveTimeline: 'ನೇರ ಸಾಧನ ಕಾರ್ಯಗತಗೊಳಿಸುವಿಕೆ',
      allowWeb: 'ಬಾಹ್ಯ ವೆಬ್ ಹುಡುಕಾಟ ಅನುಮತಿಸಿ',
      simulateFailure: 'ದೋಷ ಸಿಮ್ಯುಲೇಶನ್',
      outputLanguage: 'ಔಟ್‌ಪುಟ್ ಭಾಷೆ',
      requestLabel: 'ಸಾಮಾನ್ಯ ಭಾಷೆಯ ತನಿಖಾ ವಿನಂತಿ',
      scenariosLabel: 'ಸನ್ನಿವೇಶಗಳು:',
    },
    report: {
      timelineTitle: 'ಪರಿಶೀಲನೆ ಮತ್ತು ಸಾಧನ ಕಾರ್ಯಗತಗೊಳಿಸುವಿಕೆಯ ಕಾಲಾನುಕ್ರಮ',
      timelineEmpty: 'ಈ ತನಿಖೆಯಲ್ಲಿ ಯಾವುದೇ ಸಾಧನ ಚಾಲನೆಗಳು ದಾಖಲಾಗಿಲ್ಲ.',
      preconditions: 'ಪೂರ್ವ-ಷರತ್ತುಗಳು',
      verificationSteps: 'ಪರಿಹಾರ ನಂತರದ ಪರಿಶೀಲನಾ ಹಂತಗಳು',
      humanApprovalReq: 'ಮಾನವ ಅನುಮೋದನೆ ಅಗತ್ಯವಿದೆ',
      yesRequired: 'ಹೌದು (SRE ಗೇಟ್ ಕಡ್ಡಾಯ)',
      noNotRequired: 'ಇಲ್ಲ',
      observedFacts: '1. ಗಮನಿಸಿದ ಸತ್ಯಗಳು',
      inferences: '2. ತರ್ಕಗಳು',
      unverifiedHypotheses: '3. ಪರಿಶೀಲಿಸದ ಊಹೆಗಳು',
      missingEvidenceRisks: '4. ಕೊರತೆಯಿರುವ ಸಾಕ್ಷ್ಯ ಮತ್ತು ಅಪಾಯಗಳು',
      whatHappenedSection: 'ಏನಾಯಿತು ಮತ್ತು ಪ್ರಾಥಮಿಕ ಮೂಲ ಕಾರಣ',
      likelyCause: 'ದೃಢೀಕರಿಸಿದ / ಸಂಭವನೀಯ ಮೂಲ ಕಾರಣ',
      recommendedRemediation: 'ಶಿಫಾರಸು ಮಾಡಿದ ಪರಿಹಾರ ಸಾರಾಂಶ',
      proposedRemediation: 'ಪ್ರಸ್ತಾವಿತ ಸುರಕ್ಷಿತ ಪರಿಹಾರ ಮತ್ತು ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ ಡ್ರೈ-ರನ್',
      qualityVerification: 'ಗುಣಮಟ್ಟ ಮತ್ತು ಆಧಾರ ಪರಿಶೀಲನೆ',
      evidenceExplorer: 'ಸಾಕ್ಷ್ಯ ಶೋಧಕ',
      similarIncidents: 'ಹೋಲುವ ಹಿಂದಿನ ಘಟನೆಗಳು',
      affectedServices: 'ಬಾಧಿತ ಸೇವೆಗಳು',
      severity: 'ತೀವ್ರತೆ',
      confidenceBand: 'ವಿಶ್ವಾಸಾರ್ಹತೆಯ ಮಟ್ಟ',
      openApprovalsGate: 'ಅನುಮೋದನೆ ಗೇಟ್ ತೆರೆಯಿರಿ',
      competingHypotheses: 'ಶ್ರೇಣೀಕೃತ ಮೂಲ-ಕಾರಣ ಊಹೆಗಳು',
      evidenceGraph: 'ಸಂವಾದಾತ್ಮಕ ಸಾಕ್ಷ್ಯ ಗ್ರಾಫ್',
    },
    approvals: {
      subtitle: 'ದೃಢೀಕೃತ SRE ಅನುಮೋದನೆ ಗೇಟ್ · ಪೂರ್ವ-ಬದಲಾವಣೆ ಸ್ನ್ಯಾಪ್‌ಶಾಟ್ ಮತ್ತು ನೇರ ಪರಿಶೀಲನೆ',
      pendingQueue: 'ಬಾಕಿ ಇರುವ ಅನುಮೋದನೆ ಸರತಿ',
      auditHistory: 'ಕಾರ್ಯಗತಗೊಳಿಸುವಿಕೆ ಮತ್ತು ಪರಿಶೀಲನಾ ಇತಿಹಾಸ',
      localOutbox: 'ಸ್ಥಳೀಯ ಘಟನೆ ಸಂವಹನ ಔಟ್‌ಬಾಕ್ಸ್',
      consequences: 'ಪರಿಣಾಮಗಳು ಮತ್ತು ವ್ಯಾಪ್ತಿ:',
      reviewerSetupTitle: 'ಮೊದಲ ಬಾರಿಯ SRE ವಿಮರ್ಶಕರ ಸೆಟಪ್',
      reviewerSignInTitle: 'SRE ವಿಮರ್ಶಕರ ಸೈನ್-ಇನ್ ಅಗತ್ಯವಿದೆ',
      signOut: 'ಸೈನ್ ಔಟ್',
      rollback: 'ರೋಲ್‌ಬ್ಯಾಕ್',
      verifyGateBtn: 'ಅನಾಮಧೇಯ ಚಾಲನೆ ತಡೆಯುವುದನ್ನು ಪರೀಕ್ಷಿಸಿ',
      emptyQueue: 'ಯಾವುದೇ ಬಾಕಿ ಪರಿಹಾರ ಕ್ರಮಗಳಿಲ್ಲ. ತನಿಖಾ ಕಾರ್ಯಕ್ಷೇತ್ರದಲ್ಲಿ ಹೊಸ ತನಿಖೆಯನ್ನು ನಡೆಸಿ.',
    },
    evaluation: {
      subtitle: '13-ಸನ್ನಿವೇಶಗಳ SRE ಮೌಲ್ಯಮಾಪನ · ನೈಜ ಲ್ಯಾಬ್ ಸಾಧನಗಳು ಮತ್ತು AI ಪೂರೈಕೆದಾರರ ಪರೀಕ್ಷೆ',
      runningEval: 'ಮೌಲ್ಯಮಾಪನ ನಡೆಯುತ್ತಿದೆ...',
      runDeterministic: 'ನಿರ್ಣಾಯಕ ಸುರಕ್ಷತಾ ಪರೀಕ್ಷೆ (3)',
      runQuick: 'ತ್ವರಿತ 4-ಪ್ರಕರಣ ಪರೀಕ್ಷೆ',
      runMocked: 'ಮಾಕ್ಡ್ OpenRouter ಪೂರ್ಣ ಪರೀಕ್ಷೆ (13)',
      mockedBanner:
        'ಮಾಕ್ಡ್ OpenRouter HTTP ಪರೀಕ್ಷೆ — ನೈಜ ಲ್ಯಾಬ್ ಸಾಧನಗಳು, ಡ್ರೈ-ರನ್, ಅನುಮೋದನೆ ಗೇಟ್ ಮತ್ತು ರೋಲ್‌ಬ್ಯಾಕ್ ಪರೀಕ್ಷಿಸಲಾಗಿದೆ (ನೈಜ ಬಾಹ್ಯ LLM ಕರೆ ಅಲ್ಲ).',
      adversarialTitle: 'ಪ್ರತಿಕೂಲ ಪರೀಕ್ಷಾ ಮೋಡ್ (A–E)',
      adversarialRunAll: 'ಎಲ್ಲಾ ಪ್ರತಿಕೂಲ ಸನ್ನಿವೇಶಗಳನ್ನು ನಡೆಸಿ (A–E)',
      scenarioBreakdown: 'ಸನ್ನಿವೇಶವಾರು ವಿವರಣೆ',
    },
    kb: {
      subtitle: 'ಹೈಬ್ರಿಡ್ ಹುಡುಕಾಟ · SQLite FTS5 BM25 + TF-IDF Cosine + RRF',
      searchPlaceholder: "ರನ್‌ಬುಕ್‌ಗಳು ಮತ್ತು KB ಹುಡುಕಿ (ಉದಾ: 'PAYMENT_GATEWAY_MODE', 'blocking lock')...",
      allDomains: 'ಎಲ್ಲಾ ಡೊಮೇನ್‌ಗಳು',
      selectArticlePrompt: 'ಪೂರ್ಣ Markdown ಮೂಲವನ್ನು ನೋಡಲು ಎಡಭಾಗದ ಲೇಖನವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
    },
    memory: {
      subtitle: 'ಸೆಷನ್ ನಿರಂತರತೆ · ಮಾನವ-ಪರಿಶೀಲಿತ ಮಾದರಿಗಳು ಮತ್ತು ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
      prefsTitle: 'SRE ಮಾನದಂಡ ಮತ್ತು ವರದಿ ಆದ್ಯತೆಗಳು',
      baselineMinutes: 'ಹಸ್ತಚಾಲಿತ ತನಿಖೆಯ ಅಂದಾಜು ಸಮಯ (ನಿಮಿಷಗಳು)',
      draftTone: 'ವರದಿ ಸಾರಾಂಶ ಶೈಲಿ',
      preferredFormat: 'ಆದ್ಯತೆಯ ರಫ್ತು ಸ್ವರೂಪ',
      compactTrace: 'ಸಂಕ್ಷಿಪ್ತ ಸಾಧನ ಕಾಲಾನುಕ್ರಮ',
      compactTraceDesc: 'ತನಿಖಾ ಕಾಲಾನುಕ್ರಮದಲ್ಲಿ ಕಚ್ಚಾ ವಿವರಗಳನ್ನು ಪೂರ್ವನಿಯೋಜಿತವಾಗಿ ಮಡಚಿಡಿ',
      savePreferences: 'ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಿ',
      preferencesSaved: 'ಆದ್ಯತೆಗಳನ್ನು SQLite ಮತ್ತು ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.',
      memoryCleared: 'ಸಂಗ್ರಹಿಸಿದ ತನಿಖಾ ಮೆಮೊರಿ ತೆರವುಗೊಳಿಸಲಾಗಿದೆ.',
      storedMemory: 'ಸಂಗ್ರಹಿಸಿದ ತನಿಖಾ ಮೆಮೊರಿ',
      separationTitle: 'ಸೆಷನ್ ಮೆಮೊರಿ ಮತ್ತು ಆಡಿಟ್ ಲಾಗ್ ವಿಭಜನೆ',
      separationBody:
        'ಬಳಕೆದಾರರ ಆದ್ಯತೆಗಳು ಮತ್ತು ಮಾನವ-ಪರಿಶೀಲಿತ ಮಾದರಿಗಳು ಇಲ್ಲಿ ಸಂಗ್ರಹವಾಗುತ್ತವೆ ಮತ್ತು ತೆರವುಗೊಳಿಸಬಹುದು; ಬದಲಾಯಿಸಲಾಗದ ಭದ್ರತಾ ಆಡಿಟ್ ಲಾಗ್‌ಗಳು ಪ್ರತ್ಯೇಕವಾಗಿ ಉಳಿಯುತ್ತವೆ.',
    },
    actions: {
      approve: 'ಅನುಮೋದಿಸಿ ಮತ್ತು ಪರಿಶೀಲಿಸಿ',
      reject: 'ತಿರಸ್ಕರಿಸಿ',
      downloadPdf: 'PDF ವರದಿ',
      downloadCsv: 'CSV ಡೌನ್‌ಲೋಡ್',
      downloadJson: 'JSON ಡೌನ್‌ಲೋಡ್',
      downloadMarkdown: 'Markdown ಡೌನ್‌ಲೋಡ್',
      runEval: '13-ಪ್ರಕರಣಗಳ ಮೌಲ್ಯಮಾಪನ ಚಾಲನೆ',
      clearMemory: 'ಮೆಮೊರಿ ತೆರವುಗೊಳಿಸಿ',
      searchKb: 'ರನ್‌ಬುಕ್ ಹುಡುಕಿ',
    },
  },
};
