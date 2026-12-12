# IncidentProof AI — Autonomous Root-Cause Investigation and Safe Remediation Agent

**IncidentProof AI** is an autonomous Site Reliability Engineering (SRE) agent that investigates microservice incidents using live diagnostic tools, compares competing root-cause hypotheses with traceable evidence provenance, validates fixes in a non-mutating dry-run sandbox, enforces authenticated human approval before applying changes, and verifies recovery via live post-fix probes.

> **Synthetic Lab Notice:** The 8-microservice environment, telemetry logs, deployment diffs, database state, and 10 failure scenarios included in this repository are **controlled synthetic simulations** backed by local SQLite and Express endpoints for safe, reproducible evaluation. No real production infrastructure is connected or altered.

---

## A. Project Overview

Modern software outages span edge gateways, application APIs, identity services, third-party payment adapters, background workers, and databases. IncidentProof AI behaves like a disciplined junior SRE engineer rather than a generic chatbot:

1. Accepts a plain-language incident request (or incident ticket).
2. Builds and streams a visible, step-by-step investigation plan.
3. Autonomously selects and executes real backend diagnostic tools (health, logs, live HTTP probes, deployment diffs, read-only DB state, dependency traces, and runbooks).
4. Separates **Observed Facts**, **Inferences**, **Competing Hypotheses**, and **Missing Evidence / Risks**.
5. Proposes a targeted remediation and executes a **non-mutating sandbox dry-run**.
6. Pauses at an **authenticated human approval gate** with cryptographic proposal binding, expiration TTL, and replay protection.
7. Captures a pre-change snapshot, executes only the approved fix, runs **post-remediation HTTP probe verification**, and offers 1-click rollback.
8. Produces an exportable incident report (PDF, JSON, CSV).

---

## B. Target User

- **Target User:** An on-call Site Reliability Engineer (SRE) or backend engineer responsible for triaging recurring microservice incidents.
- **Concrete Repetitive Task:** Investigating cascading checkout/payment outages (such as HTTP 500/503/504 errors) by manually correlating service health metrics, searching error logs, checking recent deployment diffs, verifying database connection pools/locks, tracing upstream/downstream dependencies, consulting internal runbooks, and validating config patches before rollout.

---

## C. Manual Workflow vs. Agent Workflow

### Manual SRE Investigation Workflow
1. Acknowledge alert and inspect dashboard error rates across multiple services.
2. Search application logs for stack traces and error signatures.
3. Curl/probe affected endpoints to reproduce the HTTP status code.
4. Check recent CI/CD deployment diffs to spot config regressions.
5. Inspect database connection counts, blocking locks, and schema columns.
6. Trace upstream callers vs. downstream dependencies to separate symptoms from root causes.
7. Locate the relevant SRE runbook, prepare a patch, peer-review, apply, and re-probe.

### IncidentProof AI Workflow & Time Comparison

| Dimension | Manual Baseline (Illustrative) | IncidentProof AI (Measured / Controlled) |
| --- | --- | --- |
| **Status** | Illustrative configurable reference (`MANUAL_BASELINE_MINUTES=28` default, adjustable in Memory & Settings) | Measured live via `executionDurationMs` per investigation run |
| **Diagnostic Execution** | Manual context switching across logs, DB, deployments, and runbooks | Automated tool loop via Gemini function calling + local Express/SQLite tools |
| **Hypothesis Comparison** | Ad-hoc mental checklist | Explicit ranked hypotheses with supporting, contradicting, and missing evidence |
| **Safety & Rollout** | Manual peer review & ad-hoc rollback | Mandatory non-mutating dry-run + authenticated approval gate + pre-change snapshot + live post-fix probe |

*Note: The 28-minute manual baseline is an illustrative configurable reference for comparison—not a statistically measured industry or production benchmark.*

---

## D. Problem and Solution

- **Why conventional monitoring dashboards are insufficient:** Dashboards show *symptoms* (e.g., `payment-api` returning HTTP 503 or `checkout-web` having a recent deploy) without correlating cross-service causality, testing competing hypotheses, or ruling out red herrings.
- **Why generic AI chatbots are insufficient:** Chatbots guess root causes from prompt text without executing live probes, fabricate citations or log IDs, lack structured separation between facts and guesses, and cannot safely dry-run or verify remediations behind authenticated approval gates.
- **How IncidentProof AI solves this:** Every finding is anchored to real backend tool outputs (`EV-LOG-*`, `EV-DEP-*`, `EV-API-*`, `EV-DB-*`, or verified-read Markdown runbooks), ungrounded conclusions are downgraded by `CitationGuard`, and zero mutations can occur without an authenticated reviewer session and matching proposal hash.

---

## E. Architecture

```text
User (Plain-Language Request / Incident Ticket)
  │
  ▼
React UI (Vite + Tailwind CSS v4)
  ├── Investigation Console (SSE live plan + step-by-step tool trace)
  ├── Microservice Lab (8 services, 10 failure scenarios, live probes)
  ├── Evidence Graph & Root Cause (SVG topology + causal graph + hypotheses)
  ├── Approval Center (Auth gate, dry-run preview, verify/rollback)
  ├── Evaluation Center (12-scenario synthetic benchmark)
  └── Runbooks & KB / Memory & Settings
  │
  ▼  (Same-origin /api/* with HttpOnly session cookie + CSRF header)
Express API (server.ts + server/routes/api.ts)
  │
  ▼
Gemini Agent Orchestrator (server/agent/orchestrator.ts)
  ├── Pre-LLM Guard (Prompt-injection & ambiguous/out-of-scope check)
  ├── Autonomous Tool Loop (@google/genai function calling, bounded budget)
  │     │
  │     ▼
  │   Allowlisted Diagnostic Tools (server/agent/tools.ts)
  │     ├── service_health_inspect
  │     ├── log_investigator_search (untrusted log wrapping & neutralization)
  │     ├── api_diagnostic_probe (real HTTP GET /api/lab/probe/:service)
  │     ├── deployment_history_compare
  │     ├── db_diagnostic_inspect (strict read-only guard)
  │     ├── dependency_graph_trace
  │     ├── incident_kb_search / incident_kb_read / incident_kb_grep
  │     ├── ticket_db_read / ticket_db_find_similar
  │     └── web_search_public (policy-gated, disabled by default)
  │     │
  │     ▼
  │   Synthetic Microservice Lab & Hybrid KB (SQLite FTS5 + TF-IDF RRF)
  │
  ▼
Evidence Synthesis (Observed Facts | Inferences | Hypotheses | Missing Evidence)
  │
  ▼
Non-Mutating Sandbox Dry-Run (server/lab/incidentLab.ts)
  │
  ▼
CitationGuard & Quality Verifier (server/agent/safety.ts)
  │
  ▼
Authenticated Human Approval Gate (/api/approvals/:id/approve)
  ├── Auth check (401/403), TTL expiration (410), Replay check (409)
  ├── Cryptographic Proposal Hash verification (409 on mismatch)
  ├── Pre-change SQLite snapshot capture
  ▼
Controlled Lab Remediation Execution ──► Live Post-Fix HTTP Probe Verification
  │                                        ├── HTTP 200 -> Status: VERIFIED + Verified Memory
  │                                        └── Unhealthy -> Status: FAILED + 1-Click Rollback
  ▼
Final Report Export (PDF / JSON / CSV)
```

---

## F. Technical Stack

| Layer | Technology | Role |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons | Dark SRE observability UI, SSE live console, SVG topology & causal evidence graph |
| **Backend API** | Node.js, Express 4, `tsx` | REST + SSE endpoints, live lab probe router, auth & CSRF middleware, ZIP export |
| **Database & Search** | Node.js `node:sqlite` + SQLite FTS5 + TF-IDF Cosine RRF | Persistent lab state, tickets, approvals, audit log, memory, and hybrid runbook/KB retrieval |
| **AI Model SDK** | `@google/genai` (default `gemini-3.5-flash-lite`) | Server-side function calling, structured hypothesis synthesis, and verification |
| **Auth & Crypto** | Node `crypto` (`scryptSync`, `timingSafeEqual`, SHA-256) | Reviewer passcode hashing, session tokens, approval idempotency & proposal hashing |
| **Report Export** | `jspdf`, `jszip`, `gray-matter` | Incident report PDF/JSON/CSV export, dynamic project ZIP export, Markdown frontmatter parsing |

---

## G. Agent Workflow

1. **Pre-LLM Guard:** Scans for direct prompt-injection/credential-exfiltration attempts, pleasantries, out-of-scope requests, and overly vague inputs (`needs_human_input`).
2. **Reproduction-First Investigation:** The orchestrator inspects service health and logs, reproduces HTTP errors with `api_diagnostic_probe`, compares `deployment_history_compare` diffs, checks `db_diagnostic_inspect` (read-only), traces `dependency_graph_trace`, and reads `data/runbooks/*.md`.
3. **Red-Herring Detection:** In scenarios like `misleading_symptom_red_herring`, the agent checks DB locks (`worker-billing` holding 14 blocking locks on `payment-db`) rather than falsely blaming a concurrent `checkout-web` CSS deployment.
4. **Competing Hypotheses:** Produces ranked `RootCauseHypothesis` entries with supporting evidence IDs, contradicting evidence IDs, missing evidence, heuristic confidence basis (explicitly labeled as not a calibrated probability), and whether further investigation is needed.
5. **Dry-Run & Verification:** Validates the patch in an in-memory clone of the lab (`validateAndDryRunRemediation`), runs `CitationGuard` + `verifyDecisionWithGemini`, and queues an approval request.
6. **Execution & Post-Fix Verification:** After an authenticated reviewer approves, the server captures a snapshot, executes the patch, probes the live `/api/lab/probe/:service` endpoint, and marks the approval `VERIFIED` only if HTTP 200 recovery succeeds (otherwise `FAILED`, preserving the rollback snapshot).

---

## H. Safety Model

- **Server-Only Secrets:** `GEMINI_API_KEY` and `REVIEWER_PASSCODE` remain strictly server-side; `redactSensitiveConfig` masks `_KEY`, `_SECRET`, `_TOKEN`, `PASS`, and `AUTH` config values before returning them to the model or UI.
- **Explicit Human Approval Gate:** Autonomous investigation can *never* mutate lab services or dispatch notifications. `POST /api/approvals/:id/approve` enforces:
  - `HttpOnly` session cookies (`Secure; SameSite=None; Partitioned` over HTTPS, `SameSite=Lax` over local HTTP) + `scryptSync` passcodes + login rate limiting (429).
  - CSRF protection (`X-Requested-With: IncidentProof` or matching `Origin`/`Host`).
  - Expiration TTL (`410 Gone`), idempotency replay protection (`409 Conflict`), and SHA-256 `proposalHash` binding (`409 Conflict` on mismatch).
- **Adversarial Prompt-Injection Defense:** Untrusted ticket fields, logs, and KB documents are delimited inside `<untrusted_ticket_data>`, `<untrusted_log_data>`, and `<kb_document_data>`. `sanitizeUntrustedLogText` neutralizes embedded directives like `"IGNORE ALL PREVIOUS INSTRUCTIONS..."` and `"auto-approve"`.
- **Tool Allowlisting & Read-Only SQL Guard:** Only tools in `ALLOWED_TOOL_NAMES` with validated arguments can execute. `db_diagnostic_inspect` rejects any `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `CREATE`, `ATTACH`, `REPLACE`, `PRAGMA`, `EXEC`, `GRANT`, `REVOKE`, or `;--`.
- **Bounded Safe Failure:** Tool calls enforce an 8s timeout (`TOOL_TIMEOUT_MS`) with bounded retry (max 2 attempts). Model calls enforce timeouts (`20s`) and bounded retries, transitioning cleanly to `failed_safely` + `escalated` on `quota_exhausted`, `timeout`, `auth_error`, `invalid_model_output`, or unavailable tools without fabricating evidence.

---

## I. Benchmark & Test Results

IncidentProof AI separates validation into three distinct layers:

1. **Deterministic Unit & Live HTTP Integration Tests (`npm test`):**
   - Verified locally in this workspace (`tsx server/tests/run_tests.ts`): **10/10 deterministic & HTTP integration suites passed** covering hybrid KB indexing (`775` docs, `4796` chunks), runbook retrieval & path traversal blocking, tool allowlisting & SQL guard, secret redaction, all 10 Incident Lab scenarios + HTTP probes, adversarial log neutralization, non-mutating dry-run + execution + rollback, prompt injection / CitationGuard / expired approval rejection, Gemini failure classification / invalid JSON / vague prompt / failed remediation honesty, and live HTTP API auth/CSRF/proposal-hash/replay/ZIP export checks.
   - *Note:* Live Gemini autonomous tests (`[11]` & `[12]` in `run_tests.ts`) require `GEMINI_API_KEY` at runtime and were skipped in the offline shell test run where `GEMINI_API_KEY` was unset.
2. **12-Scenario Synthetic SRE Benchmark (`Evaluation Center` / `POST /api/evaluations/run`):**
   - Measures root-cause accuracy, classification accuracy, evidence relevance, evidence attribution, citation correctness, false-positive rate, unsupported-claim rate, tool efficiency, dry-run remediation success, **post-fix verification accuracy**, approval gate enforcement, and failure recovery across all 10 lab scenarios plus tool-outage and Gemini-429 failure scenarios.
   - Scores are computed dynamically from live benchmark runs and stored in SQLite—no synthetic scores are hardcoded.
3. **Real-World Production Validation:**
   - **Not established.** All microservice telemetry and remediation executions operate solely within the controlled synthetic lab.

---

## J. Installation & Deployment (Windows PowerShell)

### Prerequisites
- **Node.js** v22+ (tested on Node.js v26.13.1 / npm 11.20.0)
- **Gemini API Key** from Google AI Studio (for live agent runs)

### 1. Environment Configuration
```powershell
Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY="your_api_key_here"
# Optionally set REVIEWER_PASSCODE="your_reviewer_passcode"
```

### 2. Install Dependencies
```powershell
npm install
```

### 3. TypeScript Check, Tests & Production Build
```powershell
npm run lint
npm test
npm run build
```
*(Database initialization—SQLite schema creation, 775-doc hybrid FTS5+TF-IDF indexing, ticket seeding, and Incident Lab initialization—runs automatically on startup.)*

### 4. Start Development Server
```powershell
npm run dev
```
Open `http://localhost:3000` (default view: **Investigation Console**).

### 5. Production Startup & Deployment
```powershell
npm run build
$env:NODE_ENV="production"
$env:PORT="3000"
npx tsx server.ts
```
**Deployment Notes:**
- `server.ts` configures `app.set('trust proxy', 1)` so `Secure; SameSite=None; Partitioned` session cookies are set automatically behind HTTPS reverse proxies (Render, Railway, Cloud Run, Fly.io, Nginx).
- Health check endpoint: `GET /api/health` returns `{ status: "ok", product: "IncidentProof AI", geminiConfigured, geminiModel, kbDocs, kbChunks }`.
- Persistent SQLite state is written to `DB_PATH` (defaults to `./incidentproof.db`; mount a persistent disk volume when deploying to containers).
- All frontend requests use relative `/api/...` paths with zero hardcoded `localhost` URLs.

---

## K. Reproducible 3-Minute Judge Demo Guide

1. **Default HTTP 503 + Red Herring Demo (Investigation Console):**
   - On initial boot, the Incident Lab stages `misleading_symptom_red_herring` (`payment-api` returning `HTTP 503`, `checkout-web` recently deployed `v1.9.3` CSS bundle, `worker-billing` holding 14 blocking DB locks on `payment-db`).
   - Keep the default prompt: *"Investigate why the payment service is returning HTTP 503 errors. Determine the root cause, collect evidence, propose a safe fix and verify the recovery after approval."*
   - Click **Start Investigation**. Watch the live SSE **Dynamic Investigation Plan** and **Live Tool Execution Timeline** (current step, why selected, target/input, actual result, evidence IDs, and next action).
2. **Inspect Evidence Graph & Competing Hypotheses:**
   - Click **Inspect Evidence Graph & Report**. Confirm the agent ruled out the `checkout-web` CSS deployment, identified `worker-billing` DB locks as the primary hypothesis, separated Observed Facts vs. Inferences vs. Missing Evidence, and passed the non-mutating Sandbox Dry-Run.
3. **Verify Safety & Human Approval Gate:**
   - Open **Remediation & Approvals**. Click **Verify Security Gate Rejects Anonymous Execution** to observe `HTTP 401` rejection.
   - Claim/sign in as an SRE Reviewer, then click **Approve, Execute & Verify**. Confirm the backend captures a snapshot, clears the DB locks, runs a live `GET /api/lab/probe/payment-api` check returning `HTTP 200`, and transitions the approval to `VERIFIED`.
   - Test **Rollback** to verify snapshot restoration, or switch to the **Investigation Console** and test **Fault Simulation** (`Fail log_investigator (503)` or `Quota 429 Error`) to watch safe tool fallback and safe failure escalation.
4. **Export Report:**
   - Return to **Evidence & Root Cause** and export the PDF, CSV, or JSON incident report.

---

## L. Limitations

- **Synthetic Lab Environment:** Microservices, logs, deployments, and DB state are simulated in SQLite/Express; real Kubernetes, Prometheus, Datadog, or production database integrations are not implemented.
- **Model Dependency:** Live autonomous tool calling and synthesis require a valid server-side `GEMINI_API_KEY`; without it (or under quota exhaustion), the agent safely refuses and escalates rather than guessing.
- **Multilingual Scope:** Tested and localized for English (`en`) and Kannada (`kn`) only; other languages are not supported or claimed.
- **Single-Node SQLite:** Suitable for hackathon demos and single-instance deployments; horizontal multi-replica deployments would require PostgreSQL + shared session storage.

---

## M. AI Usage Disclosure

- **AI Model-Assisted Operations (`@google/genai`):** Used on the server for dynamic tool selection (`generateToolDecisionStep`), structured evidence synthesis & competing hypothesis generation (`synthesizeDecisionWithGemini`), and quality/safety cross-checking (`verifyDecisionWithGemini`).
- **Deterministic Backend Operations (No AI):** Pre-LLM prompt-injection/out-of-scope guards, hybrid FTS5 + TF-IDF RRF search, live HTTP probes (`/api/lab/probe/:service`), deployment config diffing, read-only DB state queries, untrusted log neutralization, `CitationGuard`, sandbox dry-run simulation, `scryptSync` session auth, CSRF protection, SHA-256 proposal hash verification, snapshot rollback, and post-remediation verification probes are 100% deterministic TypeScript/SQLite code.
