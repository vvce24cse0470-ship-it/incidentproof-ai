# IncidentProof AI — System Architecture

## 1. High-Level Overview

IncidentProof AI is structured as a single-origin full-stack Node.js + React platform backed by built-in SQLite (`node:sqlite`), hybrid FTS5 + TF-IDF retrieval, an autonomous closed-loop SRE orchestrator, an isolated 8-microservice synthetic Incident Lab, and an authenticated human approval & rollback controller.

## 2. Core Layers

### Frontend (`src/`)
- **Framework:** React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons.
- **Navigation Screens:**
  - `DashboardView.tsx` — Incident Lab & Overview: live 8-service health grid, `/api/lab/probe/:service` triggers, 11 controlled failure scenarios (including `memory_pressure`), KPI cards, confidence distribution, recent investigations, and filterable Audit Log Viewer.
  - `WorkspaceView.tsx` — Investigation Console: natural-language or ticket-linked prompts, live SSE plan (`ExecutionPlanStep[]`) & tool execution timeline (`ToolCallTrace[]`) with compact/expanded view preference, fault simulation selectors, and OpenRouter free-tier status pill.
  - `InvestigationView.tsx` — Evidence & Root Cause: SVG service dependency topology, interactive Evidence Graph (`EvidenceGraph`), ranked competing hypotheses (`RootCauseHypothesis[]`), 4-way evidence discipline (`Observed Facts`, `Inferences`, `Unverified Hypotheses`, `Missing Evidence & Risks`), preconditions & verification steps, contradiction alerts, verified memory matches, and Markdown/PDF/CSV/JSON exports.
  - `ApprovalCenterView.tsx` — Remediation & Approvals: first-run/passcode reviewer authentication, anonymous execution test button, dry-run diff preview, SHA-256 `proposalHash` verification, 5-point post-fix check details, one-click snapshot rollback, and local audit outbox.
  - `KnowledgeBaseView.tsx` — Runbooks & KB: hybrid search across 774 Markdown docs (`PlatformSRE` runbooks + `HackerRank` / `Claude` / `Visa` docs) with full-source Markdown viewer.
  - `EvaluationCenterView.tsx` — SRE Benchmark Suite: 13-scenario evaluation suite (`EVAL-01`–`EVAL-13`), deterministic-only quick runner, mocked-OpenRouter offline runner, Adversarial Judge Mode (Scenarios A–E), and JSON/Markdown report exports.
  - `MemoryView.tsx` — Memory & Settings: configurable manual triage baseline, localization (`en` / `kn`), preferred report export format & compact trace preferences, explicit Session Memory vs. Audit Log separation, and strictly verified-only resolved pattern memory.

### Backend (`server.ts`, `server/routes/api.ts`)
- **Express 4 Server:** Serves `/api/*` REST + SSE endpoints, security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), and Vite middleware (dev) or built `dist/` static SPA (production).
- **Health & Provider Status:**
  - `GET /api/health` returns server status, active provider, configured model, OpenRouter free-model policy state, KB stats, and uptime.
  - `GET /api/provider/status` supports `?probe=1` to verify live OpenRouter key reachability against `/auth/key` without consuming completion tokens.

### Autonomous SRE Orchestrator (`server/agent/orchestrator.ts`)
1. **Pre-LLM Guard (`checkPreLlmShortCircuit`, `detectPromptInjection`):** Blocks prompt injection and short-circuits pleasantries, out-of-scope, or overly vague prompts before spending tokens.
2. **Closed-Loop Tool Execution:** Uses `generateToolDecisionStep` (OpenRouter OpenAI-compatible tool calling) bounded by `MAX_INVESTIGATION_STEPS` (7) and `MAX_TOOL_CALLS_PER_TICKET` (10), with `Promise.race` per-tool deadlines (`TOOL_TIMEOUT_MS`) and duplicate-call suppression.
3. **Cross-Tool Contradiction Detection (`detectTelemetryContradictions`):** Reconciles conflicting signals across service health, HTTP probes, deployment diffs, and DB lock telemetry.
4. **Structured Synthesis (`generateStructuredJson`):** Produces `observedFacts`, `inferences`, `unverifiedHypotheses`, `missingEvidence`, ranked `hypotheses`, and a candidate `RemediationPlan`.
5. **Non-Mutating Sandbox Dry-Run (`validateAndDryRunRemediation`):** Clones lab state in memory, checks target service allowlist, secret protection, schema identifier safety, and verifies simulated `before -> after` HTTP probe recovery.
6. **CitationGuard & Quality Verifier (`enforceCitations`, `verifyDecisionDeterministic`):** Rejects ungrounded citations, unverified claims, or unapproved mutations.

### AI Provider Layer (`server/agent/llmProvider.ts`, `server/agent/openrouterClient.ts`)
- **Active Default:** `AI_PROVIDER=openrouter`, `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1`, `OPENROUTER_MODEL=openrouter/free`.
- **Free-Tier Policy:** `isFreeOpenRouterModel()` enforces `openrouter/free` or `*:free` models only; never silently routes or falls back to paid models or Gemini.
- **Compatibility:** Preserves `server/agent/geminiClient.ts` for explicit `AI_PROVIDER=gemini` usage.

### Data & Incident Lab (`server/db/database.ts`, `server/lab/incidentLab.ts`, `server/rag/`)
- **SQLite (`node:sqlite`):** Stores `kb_chunks`, `kb_chunks_fts` (FTS5), `kb_idf`, `tickets`, `investigations`, `reviewers`, `reviewer_sessions`, `approvals`, `outbox_emails`, `audit_log`, `memory_store`, `user_preferences`, `evaluation_runs`, and Incident Lab tables (`lab_services`, `lab_dependencies`, `lab_deployments`, `lab_logs`, `lab_db_state`, `lab_snapshots`, `lab_meta`).
- **Startup Recovery:** `recoverInterruptedWorkflows()` transitions abandoned `'executing'` approvals to `'failed'` and resets `'investigating'` tickets to `'open'` with audit logging.
