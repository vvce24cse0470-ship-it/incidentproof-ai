# IncidentProof AI — Project Description (Edvinci AI Hackathon 2026)

**One-Line Pitch:** An evidence-grounded autonomous SRE incident investigation and human-gated remediation platform that proves root causes with multi-source telemetry, detects contradictions, dry-runs fixes in a sandbox, and enforces cryptographic approval with automatic verified rollback.

## Overview

Modern production outages span edge gateways, identity providers, application APIs, third-party adapters, async workers, and databases. When checkout or API traffic fails, on-call Site Reliability Engineers (SREs) spend precious minutes stitching together logs, HTTP probes, deployment diffs, database locks, dependency graphs, and scattered runbooks. Generic AI chatbots make this worse by guessing root causes from prompt text without executing live checks, fabricating citations, and offering no safe execution or rollback guardrails.

**IncidentProof AI** solves this by acting like a disciplined on-call SRE rather than a chatbot:

- **Evidence-Grounded Investigation:** Runs a closed-loop workflow (`OBSERVE -> HYPOTHESIZE -> INVESTIGATE -> CORRELATE -> VALIDATE -> DECIDE -> REPORT`) over real-time Server-Sent Events (SSE), invoking only allowlisted diagnostic tools (`service_health_inspect`, `log_investigator_search`, `api_diagnostic_probe`, `deployment_history_compare`, `db_diagnostic_inspect`, `dependency_graph_trace`, and hybrid FTS5 + TF-IDF runbook/KB search).
- **Explainable Root-Cause Analysis & Contradiction Detection:** Separates **Observed Facts**, **Inferences**, **Unverified Hypotheses**, and **Missing Evidence & Risks**. Automatically detects cross-tool telemetry contradictions (such as a harmless frontend CSS deploy coinciding with runaway `worker-billing` exclusive DB row locks, or edge HTTP 429 rate-limiting while core `payment-api` is HTTP 200 healthy).
- **Controlled AI Tool Execution & Prompt-Injection Resistance:** Enforces strict tool allowlists, unexpected-argument rejection, recursive prototype-pollution blocking, read-only SQL checks, SSRF protection, secret redaction (`[REDACTED]`), and `<untrusted_log_data>` directive filtering.
- **Human-in-the-Loop Remediation, Cryptographic Verification & Safe Rollback:** Validates every proposed patch in a non-mutating in-memory sandbox dry-run (`validateAndDryRunRemediation`), binds proposals with a canonical SHA-256 `proposalHash`, enforces `HttpOnly` `scryptSync` reviewer authentication (`401`), CSRF checks (`403`), TTL expiration (`410`), and atomic replay locks (`409`). Approved changes execute against a pre-change SQLite snapshot, undergo 5-point post-fix live verification, and trigger **automatic verified rollback** if any check fails.
- **Auditable, Multilingual & Benchmark-Verified AI Architecture:** Powered by OpenRouter's free-tier API (`AI_PROVIDER=openrouter`, `OPENROUTER_MODEL=openrouter/free`) with enforced free-model policy, an immutable SQLite `audit_log`, English/Kannada (`en`/`kn`) localization, redacted Markdown/PDF/CSV/JSON exports, and a 13-case SRE benchmark + Adversarial Judge suite (Scenarios A–E) runnable offline via mocked-OpenRouter HTTP harness.

*(Note: All 11 failure scenarios—including `memory_pressure`—run in a controlled synthetic SQLite + Express Incident Lab for safe, reproducible validation; production deployment validation has not yet been established.)*
