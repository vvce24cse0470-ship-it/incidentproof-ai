import { SupportedLanguage } from './types';

export const UI_COPY: Record<
  SupportedLanguage,
  {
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
    };
    actions: {
      approve: string;
      reject: string;
      downloadPdf: string;
      downloadCsv: string;
      downloadJson: string;
      runEval: string;
      clearMemory: string;
      searchKb: string;
    };
  }
> = {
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
    },
    actions: {
      approve: 'Approve, Execute & Verify',
      reject: 'Reject Remediation',
      downloadPdf: 'Export Incident PDF',
      downloadCsv: 'Export CSV',
      downloadJson: 'Export JSON',
      runEval: 'Run 12-Scenario SRE Benchmark',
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
    workspace: {
      title: 'ಸ್ವಾಯತ್ತ ಘಟನೆ ತನಿಖಾ ಕಾರ್ಯಕ್ಷೇತ್ರ',
      subtitle: 'ಉತ್ಪಾದನಾ ದೋಷವನ್ನು ವಿವರಿಸಿ ಅಥವಾ ಸನ್ನಿವೇಶವನ್ನು ಆಯ್ಕೆಮಾಡಿ; ಏಜೆಂಟ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಸಾಕ್ಷ್ಯವನ್ನು ಸಂಗ್ರಹಿಸಿ ಸುರಕ್ಷಿತ ಪರಿಹಾರ ಸಿದ್ಧಪಡಿಸುತ್ತದೆ.',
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
    },
    actions: {
      approve: 'ಅನುಮೋದಿಸಿ ಮತ್ತು ಪರಿಶೀಲಿಸಿ',
      reject: 'ತಿರಸ್ಕರಿಸಿ',
      downloadPdf: 'PDF ವರದಿ',
      downloadCsv: 'CSV ಡೌನ್‌ಲೋಡ್',
      downloadJson: 'JSON ಡೌನ್‌ಲೋಡ್',
      runEval: '12-ಪ್ರಕರಣಗಳ ಮೌಲ್ಯಮಾಪನ ಚಾಲನೆ',
      clearMemory: 'ಮೆಮೊರಿ ತೆರವುಗೊಳಿಸಿ',
      searchKb: 'ರನ್‌ಬುಕ್ ಹುಡುಕಿ',
    },
  },
};
