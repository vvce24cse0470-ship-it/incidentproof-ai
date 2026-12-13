# 60-Second Pitch — IncidentProof AI

When a production payment API goes down, dashboards scream symptoms and generic AI chatbots guess root causes—often blaming a harmless frontend deploy while the real database lock saturates production.

**IncidentProof AI** is an evidence-grounded autonomous SRE platform that investigates outages like a disciplined on-call engineer. Using OpenRouter's free-tier models behind a strict backend tool allowlist, it executes real diagnostic probes across service health, logs, deployment diffs, read-only database diagnostics, dependencies, and 774 indexed runbooks.

It automatically detects cross-tool contradictions, separates observed facts from unverified hypotheses, and tests every remediation in a non-mutating sandbox dry-run. Crucially, no change ever touches the system without an authenticated SRE reviewer signing off on a cryptographically hashed proposal—followed by 5-point live verification and automatic verified rollback if anything regresses.

IncidentProof AI turns chaotic incident triage into explainable, auditable, and safe reliability engineering.
