# IncidentProof AI

**Evidence-grounded autonomous SRE incident investigation, causal disambiguation, and human-gated safe remediation powered by OpenRouter free-tier models.**

> **Synthetic Lab Notice:** The 8-microservice environment (`api-gateway`, `checkout-web`, `payment-api`, `auth-service`, `payment-db`, `stripe-adapter`, `fraud-engine`, `worker-billing`), telemetry logs, deployment diffs, database state, and 11 failure scenarios in this repository run inside a **controlled synthetic SQLite + Express Incident Lab**. No real production infrastructure is connected or altered.

---

## 1. Problem Statement

Production microservice outages span edge gateways, identity providers, application APIs, third-party payment adapters, background workers, and databases. On-call SREs face intense time pressure while diagnostic signals are scattered across disparate logs, service metrics, deployment diffs, database locks, and internal runbooks.

## 2. Why Existing Workflows Are Insufficient

- **Conventional Observability Dashboards:** Surface raw symptoms (e.g., `payment-api` returning HTTP 503 right after a `checkout-web` deploy) without reconciling contradicting signals, disproving red herrings, or verifying fixes before rollout.
- **Generic AI Chatbots:** Guess root causes directly from prompt text without executing controlled diagnostic probes, fabricate citations or log IDs, conflate facts with speculation, absorb unverified outputs into memory, and lack safe approval, verification, or rollback gates.

## 3. Proposed Solution

**IncidentProof AI** behaves like a disciplined on-call SRE engineer:

1. **Controlled Closed-Loop Investigation:** Executes `OBSERVE -> HYPOTHESIZE -> INVESTIGATE -> CORRELATE -> VALIDATE -> DECIDE -> REPORT` with real-time SSE plan and tool trace streaming.
2. **Allowlisted Diagnostic Tools:** Invokes only strictly schema-validated backend tools (`service_health_inspect`, `log_investigator_search`, `api_diagnostic_probe`, `deployment_history_compare`, `db_diagnostic_inspect`, `dependency_graph_trace`, `incident_kb_*`, `ticket_db_*`) under `Promise.race` deadlines.
3. **Cross-Tool Contradiction Detection:** Flags diverging signals (e.g., harmless frontend CSS release vs. `worker-billing` exclusive DB row locks; edge HTTP 429 vs. core HTTP 200) and inserts a `contradiction_reassess` step.
4. **4-Way Evidence Discipline:** Separates **Observed Facts**, **Inferences**, **Unverified Hypotheses**, and **Missing Evidence & Risks**, tracking provenance (`toolUsed`, `serviceOrComponent`, `stance`) on every item.
5. **Non-Mutating Sandbox Dry-Run:** Validates proposed remediation patches on an isolated in-memory clone before requesting human sign-off.
6. **Authenticated Human Approval Gate:** Enforces `HttpOnly` session authentication (`401`), CSRF origin/header validation (`403`), TTL expiration (`410`), atomic replay locking (`409`), and canonical SHA-256 `proposalHash` verification (`409`).
7. **5-Point Post-Fix Verification & Automatic Verified Rollback:** Captures a pre-change SQLite snapshot, applies only the approved patch, verifies 5 live health signals, and automatically rolls back (`rolled_back` / `rollback_failed`) if any check regresses.

## Who IncidentProof AI Is Built For

- **Target User:** An on-call SRE or DevOps engineer responsible for investigating service outages and performance degradation across distributed microservices, databases, edge gateways, and auth dependencies.
- **Main Task:** Investigate service failures, examine telemetry, collect evidence, identify a probable root cause, and prepare a safe, human-approved remediation plan. *(Note: No real-world user interview or external customer survey is claimed; timing comparisons below use the configurable `MANUAL_BASELINE_MINUTES=28` illustrative baseline alongside actual measured agent runs.)*

## 4. Core Features

- **Incident Lab & Overview:** Interactive 8-service mesh, live `/api/lab/probe/:service` HTTP probes, 11 failure scenarios (including `memory_pressure` plus optional malicious log-injection payloads), KPI cards, and filterable audit log viewer (`GET /api/audit`).
- **Investigation Console:** Natural-language or ticket-linked investigation runner with live SSE execution plan, step-by-step tool trace explorer (with compact/expanded trace mode), fault-simulation toggles, and English / Kannada (`en` / `kn`) localization.
- **Evidence & Root Cause Explorer:** Interactive SVG service dependency topology, causal Evidence Graph, ranked competing hypotheses, contradiction cards, preconditions & post-change verification steps, verified-only memory matches, and Markdown/PDF/CSV/JSON report exports.
- **Remediation & Approvals Gate:** First-run or `REVIEWER_PASSCODE` SRE reviewer authentication, dry-run diff preview, cryptographic proposal binding, 5-point post-fix check details, one-click snapshot rollback, and local audit outbox.
- **Runbooks & KB:** Hybrid SQLite FTS5 BM25 + TF-IDF Cosine RRF search across 774 indexed Markdown documents (`5` SRE runbooks + `769` support KB articles).
- **SRE Benchmark Suite:** 13-scenario evaluation suite (`EVAL-01`–`EVAL-13`) with transparent executed/skipped denominators, Adversarial Judge Mode (Scenarios A–E), deterministic-only and local mocked-OpenRouter offline runners, and JSON/Markdown benchmark report downloads.

## 5. Architecture & System Workflow

See [docs/architecture.md](docs/architecture.md) for full diagrams and component breakdowns.

```text
React 19 UI (Vite + Tailwind CSS v4)
  ├── Incident Lab & Overview  ├── Investigation Console (SSE)
  ├── Evidence & Root Cause    ├── Remediation & Approvals Gate
  ├── Runbooks & KB            ├── SRE Benchmark Suite (Eval + Adversarial A-E)
  └── Memory & Settings
         │  Same-origin /api/* (HttpOnly cookie + CSRF check)
         ▼
Express 4 API (server.ts + server/routes/api.ts)
         │
         ▼
Autonomous SRE Orchestrator (server/agent/orchestrator.ts)
  ├── Pre-LLM Guard (prompt-injection, out-of-scope, vague check)
  ├── AI Provider Layer (server/agent/llmProvider.ts -> OpenRouter default)
  ├── Allowlisted Tools (server/agent/tools.ts + toolSchemas.ts)
  ├── Contradiction Detector & Verified-Only Memory Matcher
  ├── Non-Mutating Sandbox Dry-Run (server/lab/incidentLab.ts)
  └── CitationGuard & Quality Verifier (server/agent/safety.ts)
         │
         ▼
Authenticated Approval Gate (/api/approvals/:id/approve)
  └── Snapshot -> Execute Patch -> 5-Point Verification -> Auto-Rollback on Failure
```

## 6. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons, `jspdf` |
| **Backend** | Node.js 22+, Express 4, `tsx`, `dotenv`, `jszip`, `gray-matter` |
| **Database & Search** | Built-in `node:sqlite` (WAL mode), SQLite FTS5 BM25 + TF-IDF Cosine RRF |
| **AI Inference** | OpenRouter OpenAI-compatible Chat Completions API (`openrouter/free`, free-tier policy enforced); optional legacy `@google/genai` fallback if explicitly selected |
| **Security & Auth** | Node `crypto` (`scryptSync`, `timingSafeEqual`, SHA-256), `HttpOnly` sessions, CSRF validation |

## 7. Security Architecture

See [docs/security.md](docs/security.md) for full details. Key controls:
- Prompt-injection detection (`detectPromptInjection`) and untrusted data neutralization (`sanitizeUntrustedData` with `<untrusted_*_data>` delimiters).
- Strict tool allowlist (`ALLOWED_TOOL_NAMES`), unexpected-field rejection, recursive prototype-pollution blocking (`hasPrototypePollutionKey`), read-only SQL validation, and path-traversal sandboxing.
- Secret redaction (`redactSensitiveConfig`, `redactSecretsForExport`, `sanitizeErrorForClient`) covering `OPENROUTER_API_KEY`, `sk-or-*`, `GEMINI_API_KEY`, `REVIEWER_PASSCODE`, and credential fields.
- SSRF guard (`validateSafeExternalUrl`) blocking private/metadata/CGNAT/loopback hosts.
- Cryptographic `proposalHash` binding, approval TTL expiration (`410`), atomic single-execution claiming (`409`), and authenticated `scryptSync` reviewer sessions (`401`/`403`).

## 8. AI Provider Architecture (OpenRouter Free-Tier)

- **Default Configuration:** `AI_PROVIDER=openrouter`, `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1`, `OPENROUTER_MODEL=openrouter/free`.
- **Free-Model Policy:** `isFreeOpenRouterModel()` permits only `openrouter/free` or `:free` models and blocks paid models at startup and request time. There is **no silent fallback to paid models or Gemini**.
- **Resilience:** `server/agent/openrouterClient.ts` handles structured JSON (with automatic fallback if a free model rejects `response_format`), OpenAI tool calling, `AbortController` timeouts, bounded retries with 429 backoff, and full error classification (`provider_unavailable`, `quota_exhausted`, `auth_error`, `model_error`, `invalid_model_output`, `invalid_tool_call`, `timeout`, `network_error`, `unknown`).

## 9. Evaluation Methodology & Measured Results

Validation is separated into transparent layers (never counting skipped cases as passed):

- **TypeScript Check (`npm run lint`):** `tsc --noEmit` — **0 errors**.
- **Deterministic & Integration Test Suite (`npm test`):** **17 test suites** covering hybrid RAG (`774` docs, `4,830` chunks), all `11` Incident Lab scenarios, sandbox dry-run, multi-service snapshot rollback, security/SSRF/redaction/CSRF/auth/replay/race-condition (`Promise.all`) gates, SQLite WAL recovery, and **8/8 OpenRouter provider unit & mocked HTTP integration checks**.
- **Deterministic Benchmark (`npm run benchmark:deterministic`):** **3/3 deterministic benchmark cases** (`EVAL-08`, `EVAL-10`, `EVAL-11`) passed (**100%**) and **5/5 Adversarial Judge Scenarios (A–E)** passed in **0.67s** (`10` live-LLM cases explicitly marked `SKIPPED` and excluded from denominators when running offline/without `OPENROUTER_API_KEY`).
- **Mocked-OpenRouter Full Suite (`npm run benchmark:mocked`):** **13/13 benchmark cases** (`3/3` deterministic + `10/10` mocked-OpenRouter end-to-end tool/approval/rollback cases, **100%** Task Completion, **100%** Root Cause Accuracy, **100%** Approval Gate Enforcement) and **5/5 Adversarial Judge Scenarios (A–E)** passed in **4.39s** against a local loopback OpenRouter HTTP harness.
- **Live OpenRouter Evaluation (`npm run benchmark:smoke`):** Pending user-supplied `OPENROUTER_API_KEY` at runtime (`OPENROUTER_API_KEY` is intentionally unset in this offline repository environment).
- **Production Validation:** Not established (controlled synthetic Incident Lab only).

### Manual vs. IncidentProof AI Time Comparison

| Activity | Manual workflow (`MANUAL_BASELINE_MINUTES=28` illustrative estimate) | IncidentProof AI (`benchmark:deterministic` measured) | IncidentProof AI (`benchmark:mocked` local harness measured) | Live OpenRouter (`openrouter/free`) |
| --- | --- | --- | --- | --- |
| **Initial investigation** | ~5 min (illustrative estimate) | ~0.02s avg per case (measured) | ~0.04s avg per case (measured) | Pending live `OPENROUTER_API_KEY` run |
| **Evidence collection** | ~10 min (illustrative estimate) | Instant pre-LLM / mock stubs (measured) | ~0.12s avg per case (measured) | Pending live `OPENROUTER_API_KEY` run |
| **Root-cause assessment** | ~7 min (illustrative estimate) | ~0.01s avg per case (measured) | ~0.08s avg per case (measured) | Pending live `OPENROUTER_API_KEY` run |
| **Remediation preparation** | ~6 min (illustrative estimate) | Verified in Scenario E: 32ms (measured) | ~0.05s avg per case (measured) | Pending live `OPENROUTER_API_KEY` run |
| **Total time** | **28.0 min** (illustrative configured baseline) | **0.67s** (3 deterministic + 5 judge scenarios, measured) | **4.39s** (13 eval cases + 5 judge scenarios, measured) | Pending live `OPENROUTER_API_KEY` run |

See [docs/testing.md](docs/testing.md), [docs/benchmark-dataset.md](docs/benchmark-dataset.md), and [docs/evaluation-report.md](docs/evaluation-report.md) for full details.

## 10. Installation, Environment Setup & Running (Windows PowerShell)

### Prerequisites
- **Node.js 22+** (built-in `node:sqlite` requires Node 22.5+)
- **OpenRouter API Key** (free account key from https://openrouter.ai for live AI investigations; server and all deterministic tests run without it)

### Setup & Run
```powershell
# 1. Install dependencies
npm install

# 2. Configure environment
Copy-Item .env.example .env
# Edit .env and set:
#   AI_PROVIDER=openrouter
#   OPENROUTER_API_KEY=sk-or-v1-...
#   OPENROUTER_MODEL=openrouter/free
# Optionally set REVIEWER_PASSCODE=your-passcode

# 3. Verify TypeScript, tests, deterministic benchmark & build
npm run lint
npm test
npm run benchmark:deterministic
npm run build

# 4. Start development server (http://localhost:3000)
npm run dev

# Or start production server (http://localhost:3000)
npm start
```

### Testing Commands
```powershell
npm run lint                     # TypeScript check
npm test                         # Full deterministic + mocked OpenRouter + HTTP integration suite
npm run benchmark:deterministic  # Deterministic eval cases + Adversarial Judge A-E
npm run benchmark:mocked         # Full 13-case benchmark via local mocked-OpenRouter HTTP harness
npm run benchmark:smoke          # Limited 4-case live smoke check (requires OPENROUTER_API_KEY)
npm run benchmark                # Full 13-case benchmark (requires OPENROUTER_API_KEY for live cases)
```

## 11. Demonstration

See [docs/demo-script.md](docs/demo-script.md) for the exact step-by-step live demo and the deterministic fallback demo if OpenRouter free-tier rate limits occur.

## 12. Limitations & Future Improvements

- **Limitations:** Runs against a synthetic SQLite/Express lab rather than live Kubernetes/Prometheus/cloud databases; free-tier OpenRouter models may experience upstream rate limits (`429`); UI localized in English and Kannada only; single-node SQLite persistence.
- **Future Improvements:** Read-only connectors for Kubernetes/Prometheus/Grafana/OpenTelemetry, organization SSO/RBAC, multi-instance PostgreSQL backend, and automated regression evals in CI against curated incident replays.

## 13. License

Released under the [MIT License](LICENSE).
