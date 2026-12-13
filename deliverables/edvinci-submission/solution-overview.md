# Solution Overview — IncidentProof AI

IncidentProof AI is an autonomous, security-hardened SRE investigation and remediation platform designed around **verifiable evidence** and **human authority**.

## End-to-End Workflow

1. **Triage & Pre-LLM Safety Guard:** Detects prompt-injection, secret-exfiltration, out-of-scope, or overly vague requests before invoking the LLM.
2. **Bounded Closed-Loop Diagnosis:** Powered by OpenRouter (`openrouter/free`), the orchestrator streams a live investigation plan over SSE and dynamically invokes allowlisted diagnostic tools under `Promise.race` deadlines.
3. **Contradiction Detection & Causal Disambiguation:** Cross-checks service health, HTTP probes, deployment diffs, and DB state to catch red herrings and edge-vs-core mismatches.
4. **4-Way Evidence Discipline & Competing Hypotheses:** Ranks candidate hypotheses with explicit `supportingEvidenceIds`, `contradictingEvidenceIds`, `whyLessLikely` explanations, and strict separation of **Observed Facts**, **Inferences**, **Unverified Hypotheses**, and **Missing Evidence & Risks**.
5. **Non-Mutating Sandbox Dry-Run:** Clones lab state in memory to validate preconditions, secret protection, and simulated `before -> after` HTTP probe recovery without mutating live state.
6. **Authenticated Human Approval Gate:** Queues a cryptographically bound (`proposalHash`) approval request requiring an authenticated SRE reviewer (`scryptSync` session + CSRF protection + TTL + atomic replay guard).
7. **5-Point Post-Fix Verification & Auto-Rollback:** Captures a pre-change snapshot, applies the approved fix, verifies 5 live health signals, promotes verified resolutions to human-verified memory, and automatically rolls back on any regression.
8. **Immutable Audit, Preferences & Export:** Records every investigation, tool trace, approval, and rollback in SQLite `audit_log` separately from lightweight SRE preferences (`en`/`kn` language, `preferred_report_format`, `compact_trace_view`, baseline minutes), with redacted Markdown, PDF, CSV, and JSON report exports.
