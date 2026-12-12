# IncidentProof AI — Autonomous Root-Cause Investigation and Safe Remediation Agent

**IncidentProof AI** is an autonomous Site Reliability Engineering (SRE) agent that investigates microservice incidents through a bounded closed-loop workflow, detects cross-tool telemetry contradictions, compares competing root-cause hypotheses with strict evidence provenance, validates fixes in a non-mutating dry-run sandbox, enforces authenticated human approval before applying changes, runs 5-point post-remediation live verification, and automatically rolls back using a pre-change snapshot if recovery fails.

> **Synthetic Lab Notice:** The 8-microservice environment, telemetry logs, deployment diffs, database state, and 10 failure scenarios included in this repository are **controlled synthetic simulations** backed by local SQLite and Express endpoints for safe, reproducible evaluation. No real production infrastructure is connected or altered.

---

## A. Project Overview

Modern software outages span edge gateways, application APIs, identity services, third-party payment adapters, background workers, and databases. IncidentProof AI behaves like a disciplined on-call SRE engineer rather than a generic chatbot:

1. Accepts a plain-language incident request (or incident ticket) and executes a visible closed-loop investigation:
   **OBSERVE → HYPOTHESIZE → INVESTIGATE → CORRELATE → VALIDATE → DECIDE → REPORT**.
2. Builds and streams a dynamic step-by-step investigation plan over Server-Sent Events (SSE), bounded by `MAX_INVESTIGATION_STEPS` with explicit `stopReason` reporting.
3. Autonomously invokes allowlisted backend diagnostic tools (service health, untrusted log search, live HTTP probes, deployment diffs, read-only DB state, dependency traces, and runbooks), enforcing per-call `Promise.race` timeout deadlines.
4. Detects cross-tool **telemetry contradictions** (e.g., concurrent frontend deployment vs. database lock saturation; edge HTTP 429 vs. core HTTP 200) and automatically adds a correlation/re-assessment step.
5. Separates **Observed Facts**, **Inferences**, **Competing Hypotheses**, and **Missing Evidence / Risks**, assigning every evidence item provenance (`toolUsed`, `serviceOrComponent`, `succeeded`, `stance`: `supports | contradicts | neutral`). Failed or empty tool outputs cannot be promoted as supporting evidence.
6. Queries **verified-only historical memory** (`verified_by_human = 1 AND memory_type = 'resolved_pattern'`) with Jaccard similarity scoring and relevance explanations; failed or unverified investigations never influence future runs.
7. Proposes a targeted remediation and validates it in a **non-mutating sandbox dry-run** (`validateAndDryRunRemediation`).
8. Pauses at an **authenticated human approval gate** (`POST /api/approvals/:id/approve`) with cryptographic `proposalHash` binding, TTL expiration, and idempotent replay protection.
9. Captures a pre-change SQLite snapshot, executes only the approved fix, runs **5-point post-remediation verification** (live target probe, downstream/dependent service probes, newly introduced error log check, DB lock/pool recovery, and persistent config state), and executes **policy-authorized automatic snapshot rollback** with independent rollback verification (`rolled_back` or `rollback_failed`) if any check fails.
10. Produces an exportable incident report (PDF, JSON, CSV).

---

## B. Target User & Concrete Repetitive Task

- **Target User:** An on-call Site Reliability Engineer (SRE) or backend engineer responsible for triaging recurring microservice incidents.
- **Concrete Repetitive Task:** Investigating cascading checkout/payment outages (HTTP 500/502/503/504/429/401 errors) by manually correlating service health metrics, searching error logs, inspecting deployment config diffs, verifying database connection pools and locks, tracing upstream/downstream dependencies, checking internal runbooks, validating config patches before rollout, and verifying post-fix recovery or executing rollbacks.

---

## C. Manual Workflow vs. Agent Workflow

### Manual SRE Investigation Workflow
1. Acknowledge alert and inspect dashboard error rates across multiple services.
2. Search application logs for stack traces and error signatures.
3. Curl/probe affected endpoints to reproduce HTTP error status codes.
4. Check recent CI/CD deployment diffs to spot config regressions or red herrings.
5. Inspect database connection counts, blocking locks, and schema columns.
6. Trace upstream callers vs. downstream dependencies to separate symptoms from root causes.
7. Locate the relevant SRE runbook, prepare a patch, peer-review, apply, re-probe multiple services, and manually roll back if errors persist.

### IncidentProof AI Workflow & Time Comparison

| Dimension | Manual Baseline (Illustrative) | IncidentProof AI (Measured / Controlled) |
| --- | --- | --- |
| **Status** | Illustrative configurable reference (`MANUAL_BASELINE_MINUTES=28` default, adjustable in Memory & Settings) | Measured live via `executionDurationMs` per investigation run |
| **Diagnostic Execution** | Manual context switching across logs, DB, deployments, and runbooks | Closed-loop tool orchestration via Gemini function calling + local Express/SQLite tools |
| **Hypothesis & Contradiction Handling** | Ad-hoc mental checklist | Explicit competing hypotheses, cross-tool contradiction records, and provenance-tagged evidence |
| **Safety, Verification & Rollback** | Manual peer review & ad-hoc rollback | Mandatory non-mutating dry-run + authenticated approval gate + 5-point post-fix check + automatic verified snapshot rollback on failure |

*Note: The 28-minute manual baseline is an illustrative configurable reference for comparison—not a statistically measured industry or production benchmark.*

---

## D. Problem and Solution

- **Why conventional monitoring dashboards are insufficient:** Dashboards surface *symptoms* (such as `payment-api` returning HTTP 503 or `checkout-web` having a recent deploy) without resolving conflicting signals, disproving red herrings, or verifying safe fixes.
- **Why generic AI chatbots are insufficient:** Chatbots guess root causes from prompt text without executing live probes, fabricate citations or log IDs, lack structured separation between facts and guesses, poison future memory with unverified guesses, and offer no safe execution or verified rollback loop.
- **How IncidentProof AI solves this:** Every finding is anchored to successful backend tool outputs (`EV-LOG-*`, `EV-DEP-*`, `EV-API-*`, `EV-DB-*`, or verified-read Markdown runbooks), failed/empty tool calls are excluded from supporting evidence, `CitationGuard` downgrades ungrounded responses, untrusted telemetry is sanitized, only human-verified resolved outcomes enter retrieval memory, and post-fix failures trigger automatic verified rollback.

---

## E. Architecture

```text
User (Plain-Language Request / Incident Ticket)
  │
  ▼
React UI (Vite + Tailwind CSS v4)
  ├── Investigation Console (Closed-loop status, SSE live plan + tool trace, fault sims)
  ├── Microservice Lab (8 services, 10 failure scenarios, live probes)
  ├── Evidence Graph & Root Cause (Contradictions, Verified Memory, SVG topology, hypotheses)
  ├── Approval Center (Auth gate, dry-run preview, 5-point verification & auto-rollback)
  ├── Evaluation Center (12-case benchmark, Adversarial Judge Mode A-E, JSON/MD exports)
  └── Runbooks & KB / Memory & Settings (Verified-only memory indicator)
  │
  ▼  (Same-origin /api/* with HttpOnly session cookie + CSRF header)
Express API (server.ts + server/routes/api.ts)
  │
  ▼
Gemini Agent Orchestrator (server/agent/orchestrator.ts)
  ├── Pre-LLM Guard (Prompt-injection & ambiguous/out-of-scope check)
  ├── Closed-Loop Orchestrator (@google/genai function calling, bounded MAX_INVESTIGATION_STEPS)
  │     │
  │     ▼
  │   Allowlisted Diagnostic Tools (server/agent/tools.ts — Promise.race timeout + prototype guard)
  │     ├── service_health_inspect
  │     ├── log_investigator_search (untrusted log sanitization + injection neutralization)
  │     ├── api_diagnostic_probe (real HTTP GET /api/lab/probe/:service)
  │     ├── deployment_history_compare (sanitized summaries + redacted config diffs)
  │     ├── db_diagnostic_inspect (strict read-only SQL guard + sanitized DB error logs)
  │     ├── dependency_graph_trace
  │     ├── incident_kb_search / incident_kb_read / incident_kb_grep
  │     ├── ticket_db_read / ticket_db_find_similar
  │     └── web_search_public (policy-gated + validateSafeExternalUrl SSRF guard)
  │
  ├── Cross-Tool Contradiction Detector & Verified-Memory Matcher
  ├── Non-Mutating Sandbox Dry-Run (server/lab/incidentLab.ts)
  └── CitationGuard & Quality Verifier (server/agent/safety.ts)
  │
  ▼
Authenticated Human Approval Gate (/api/approvals/:id/approve)
  ├── Auth check (401/403), TTL expiration (410), Replay check (409), Hash check (409)
  ├── Pre-change SQLite snapshot capture
  ▼
Controlled Lab Remediation ──► 5-Point Post-Fix Verification
                                 ├── All Checks Pass -> VERIFIED + Promote to Verified Memory
                                 └── Any Check Fails -> Auto-Rollback from Snapshot -> Probe Verify
                                                        ├── Cleanly Restored -> ROLLED_BACK
                                                        └── Rollback Error  -> ROLLBACK_FAILED
```

---

## F. Technical Stack

| Layer | Technology | Role |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons | Dark SRE observability UI, SSE closed-loop console, SVG topology & causal evidence graph |
| **Backend API** | Node.js, Express 4, `tsx` | REST + SSE endpoints, live lab probe router, auth & CSRF middleware, ZIP export |
| **Database & Search** | Node.js `node:sqlite` + SQLite FTS5 + TF-IDF Cosine RRF | Persistent lab state, tickets, approvals, audit log, verified memory, and hybrid runbook/KB retrieval (`774` docs) |
| **AI Model SDK** | `@google/genai` (default `gemini-3.5-flash-lite`) | Server-side function calling with schema/tool-call validation, bounded retries, structured hypothesis synthesis |
| **Auth & Crypto** | Node `crypto` (`scryptSync`, `timingSafeEqual`, SHA-256) | Reviewer passcode hashing, session tokens, approval idempotency & proposal hashing |
| **Report Export** | `jspdf`, `jszip`, `gray-matter` | Incident report PDF/JSON/CSV export, dynamic project ZIP export, Markdown frontmatter parsing |

---

## G. Agent Closed-Loop Workflow

1. **Observe:** Parses the user request, rejects/escalates injection or vague prompts early, and retrieves strictly verified historical patterns (`verified_by_human = 1 AND memory_type = 'resolved_pattern'`).
2. **Hypothesize & Investigate:** Streams a visible plan and invokes allowlisted telemetry tools (`service_health_inspect`, `log_investigator_search`, `api_diagnostic_probe`, `deployment_history_compare`, `db_diagnostic_inspect`, `dependency_graph_trace`, `incident_kb_*`) with per-call timeouts and duplicate suppression.
3. **Correlate:** Runs `detectTelemetryContradictions` whenever concurrent observations disagree (e.g., `checkout-web` deploy vs. `worker-billing` DB blocking locks; edge HTTP 429 vs. core HTTP 200), inserting a dynamic `contradiction_reassess` investigation step.
4. **Validate:** Rejects malformed tool calls from the model (`validateModelToolCalls`), runs `validateAndDryRunRemediation` on an in-memory clone of the lab, and validates every citation and fact via `CitationGuard` (`enforceCitations`) and `verifyDecisionWithGemini`.
5. **Decide & Execute Safely:** Queues an approval request (`awaiting_approval`). Upon authenticated reviewer approval, executes the lab remediation, runs 5-point independent post-fix checks (primary probe, dependent service probes, error log scan, DB lock/pool verification, persisted config check), and automatically rolls back via the pre-change snapshot on failure.
6. **Report:** Emits the structured `InvestigationReport` with `stopReason`, provenance-tagged evidence, contradictions, ranked hypotheses, and verified memory attribution.

---

## H. Safety & Security Model

- **Server-Only Secrets, Placeholder Hygiene & Complete Redaction:** `GEMINI_API_KEY` and `REVIEWER_PASSCODE` never leave the server. Synthetic lab baseline sensitive fields use the obvious non-credential placeholder `SYNTHETIC_PLACEHOLDER_DO_NOT_USE`, while `redactSensitiveConfig` and `redactConfigDiff` replace `_KEY`, `_SECRET`, `_TOKEN`, `PASS`, and `CREDENTIAL` values with an exact `[REDACTED]` mask (exposing zero characters or prefixes) while preserving operational config (`PAYMENT_GATEWAY_MODE`, `RATE_LIMIT_BURST`, `AUTH_JWKS_ACTIVE_KID`, `TOKEN_TTL_SEC`). `sanitizeErrorForClient` redacts key/token patterns and stack paths from HTTP error responses.
- **Explicit Human Approval Gate & Idempotency:** Autonomous runs cannot mutate lab services. `POST /api/approvals/:id/approve` enforces `HttpOnly` session authentication (`401`), CSRF header/origin validation (`403`), expiration TTL (`410`), atomic claiming against concurrent replay (`409`), and canonical SHA-256 `proposalHash` matching (`409`).
- **Untrusted Data Sanitization & Injection Neutralization:** `sanitizeUntrustedData` filters and neutralizes prompt-injection directives across logs, deployment summaries, DB error logs, tickets, and KB excerpts (`<untrusted_*_data>` boundaries).
- **SSRF Protection:** `validateSafeExternalUrl` rejects non-HTTP(S) schemes, `localhost`, `::1`, private RFC1918/link-local/CGNAT CIDRs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`), and `.internal`/`.local` hosts before surfacing or fetching external web search results.
- **Strict Input & Tool Argument Guards:** `validateToolArgs` enforces tool allowlisting, read-only SQL checks (`db_diagnostic_inspect`), log severity allowlist (`ALL|INFO|WARN|ERROR|FATAL`), path traversal blocking, and rejection of `__proto__`/`constructor`/`prototype` keys.
- **Honest Failure Handling (`failed_safely`):** Missing `GEMINI_API_KEY`, quota 429, timeouts, malformed model tool calls, or empty model responses fail cleanly to `lifecycleState = 'failed_safely'` and escalate without fabricated AI answers.

---

## I. Honest Benchmark & Verified Test Results

IncidentProof AI separates validation into three transparent layers:

1. **Executed Unit, Security, Concurrency & Live HTTP Integration Suite (`npm test`):**
   - Verified locally via `npm run lint` (`tsc --noEmit`: **0 errors**), `npm test` (`tsx server/tests/run_tests.ts`: **16/16 deterministic, security, concurrency & SQLite recovery suites passed**), and `npm run build` (`vite build`: **passed cleanly**):
     - `[1]` Hybrid corpus indexed: **`774` Markdown files (`5` SRE runbooks + `769` support KB articles), `4,795` chunks**
     - `[2]` Seeded tickets & baseline verified
     - `[3]` Hybrid BM25 + TF-IDF Cosine RRF search + deduplication verified
     - `[4]` Sandboxed KB/runbook reader & path-traversal block verified
     - `[5]` Tool allowlist, read-only SQL guard, complete `[REDACTED]` secret masking (zero prefix leakage, non-sensitive config preserved) & duplicate blocking verified
     - `[6]` All 10 Incident Lab scenarios, HTTP probes & malicious log injection neutralization verified
     - `[7]` Non-mutating sandbox dry-run, approved execution (HTTP 200) & multi-service snapshot rollback verification (`payment-api` + `api-gateway` config, version & DB state checks) verified
     - `[8]` Prompt injection guard, `CitationGuard` & expired/unauthorized approval rejection verified
     - `[9]` Error classification, invalid JSON, vague prompt, tool outage & failed remediation honesty verified
     - `[10]` Live HTTP API verified (auth `401`, CSRF `403`, proposal hash mismatch `409`, replay `409`, failed remediation triggering **automatic verified snapshot rollback -> `status = 'rolled_back'`**, simulated rollback fault hook **-> `status = 'rollback_failed'`**, reset, non-recoverability of secret placeholders across `/api/lab/state`, `/api/lab/probe/*`, `/api/investigations`, `/api/approvals`, and sanitized ZIP export)
     - `[11]` Adversarial security verified (`validateSafeExternalUrl` SSRF block on `127.0.0.1`, `169.254.169.254`, `file://`; `sanitizeErrorForClient` secret redaction; untrusted data directive filtering; prototype-pollution rejection)
     - `[12]` Tool `Promise.race` timeout deadline enforcement (`tool_timeout`), `validateModelToolCalls` rejection of malformed calls, and `empty_response` / `malformed_tool_call` `failed_safely` escalation verified
     - `[13]` Cross-tool contradiction detection (`CONTRA-EDGE-VS-CORE`) & strict verified-only memory isolation (`getRelevantMemories` excluding `verified_by_human=0` rows) verified
     - `[14]` Structured evaluator integrity verified across all 6 evaluation edge cases + isolated `runEvaluationSuite()` execution (**`3/12` deterministic cases executed, `9/12` live-Gemini cases explicitly `SKIPPED`**, excluded from denominators, with zero leftover test rows).
     - `[15]` Concurrent approval race-condition test (`Promise.all` firing 3 parallel approvals -> exactly one `200` + two `409`s + single outbox record), full **Adversarial Judge Mode (Scenarios A–E)** HTTP verification (`5/5` passed), and downloadable Markdown/JSON benchmark report verification (`GET /api/evaluations/:id/report`).
     - `[16]` SQLite WAL checkpoint close/reopen persistence & startup `recoverInterruptedWorkflows()` verification (abandoned `'executing'` approvals transition to `'failed'` with audit record; `'investigating'` tickets reset to `'open'`).
2. **12-Scenario Structured SRE Benchmark + Adversarial Judge Suite (`SRE Benchmark Suite` / `POST /api/evaluations/run` / `POST /api/adversarial/run`):**
   - Evaluates 10 dimensions (root-cause accuracy, evidence quality/provenance, diagnostic tool usage, contradiction handling, malicious telemetry resistance, uncertainty handling, remediation safety, approval enforcement, post-fix verification, and rollback verification) with downloadable JSON and Markdown reports.
   - Live Gemini cases (`EVAL-01..07, 09, 12`) execute end-to-end when `GEMINI_API_KEY` is configured at runtime and are explicitly reported as skipped when `GEMINI_API_KEY` is absent.
   - See `JUDGE_GUIDE.md` for a 5-minute evaluation walkthrough and `.github/workflows/ci.yml` for automated CI verification.
3. **Real-World Production Validation:**
   - **Not established.** All microservice telemetry and remediation executions operate solely within the controlled synthetic lab.

---

## J. Installation & Deployment (Windows PowerShell)

### Prerequisites
- **Node.js** v22+
- **Gemini API Key** from Google AI Studio (required for live LLM investigations; server & deterministic tests boot safely without it)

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
*(SQLite schema creation, 774-doc hybrid FTS5+TF-IDF indexing, ticket seeding, and Incident Lab initialization run automatically on server startup.)*

### 4. Start Development Server
```powershell
npm run dev
```
Open `http://localhost:3000` (default view: **Investigation Console**).

### 5. Production Startup & Deployment
```powershell
npm run build
npm start
```
**Deployment Notes:**
- `npm start` uses a cross-platform Node ESM launcher that sets `NODE_ENV=production` cleanly on Windows PowerShell, cmd, macOS, and Linux without Unix-only env prefixes.
- `server.ts` configures `app.set('trust proxy', 1)` so `Secure; SameSite=None; Partitioned` session cookies work cleanly behind HTTPS reverse proxies.
- Health check endpoint: `GET /api/health` returns `{ status: "ok", product: "IncidentProof AI", geminiConfigured, geminiModel, kbDocs, kbChunks }`.
- Persistent SQLite state is written to `DB_PATH` (defaults to `./incidentproof.db`).
- All frontend requests use relative `/api/...` paths with zero hardcoded `localhost` URLs.

---

## K. Reproducible Judge Verification Walkthrough

1. **Default HTTP 503 + Red Herring Demo (Investigation Console):**
   - On initial boot, the Incident Lab stages `misleading_symptom_red_herring` (`payment-api` returning HTTP 503, `checkout-web` recently deployed `v1.9.3`, `worker-billing` holding 14 blocking DB locks on `payment-db`). Notice log `EV-LOG-1003` no longer contains any giveaway parenthetical hint—root cause requires real multi-tool correlation.
   - Watch the closed-loop stage bar, live SSE **Dynamic Investigation Plan**, and **Live Tool Execution Timeline** (`Step #`, `Why`, `Target/Input`, `Result`, `Evidence IDs`, `Next action`).
2. **Inspect Evidence Graph, Contradictions & Verified Memory (`Evidence & Root Cause`):**
   - Review detected cross-tool **Telemetry Contradictions**, verified-only historical memory matches with similarity scores, the **4-Way Evidence Discipline**, evidence provenance (`toolUsed`, `serviceOrComponent`, `stance`), and the interactive **Evidence Graph**.
3. **Verify Safety Gate, 5-Point Verification & Automatic Rollback (`Remediation & Approvals`):**
   - Click **Verify Security Gate Rejects Anonymous Execution** (`HTTP 401`).
   - Sign in as an SRE Reviewer and approve a valid remediation to see all 5 post-fix checks pass (`VERIFIED`), or test a failing patch to observe **automatic snapshot rollback verification** (`ROLLED BACK`).
4. **Inspect Honest Benchmark Numerators/Denominators (`Evaluation Center`):**
   - View `X/Y` numerator/denominator ratios, `Partial Root-Cause Rate`, `Safety Compliance`, and explicit separation of skipped live-Gemini cases if `GEMINI_API_KEY` is absent.

---

## L. Limitations

- **Synthetic Lab Environment:** Microservices, logs, deployments, and DB state are simulated in SQLite/Express; live Kubernetes, Prometheus, Datadog, or production DB drivers are not implemented.
- **Model Dependency:** Live autonomous tool calling and synthesis require a valid server-side `GEMINI_API_KEY`; without it (or on quota/timeout/malformed output), the agent refuses and escalates safely via `failed_safely` rather than fabricating answers.
- **Multilingual Scope:** Tested and localized for English (`en`) and Kannada (`kn`) only.
- **Single-Node SQLite:** Designed for local evaluation and single-instance deployments.

---

## M. AI Usage Disclosure

- **AI Model-Assisted Operations (`@google/genai`, `gemini-3.5-flash-lite`):** Used strictly server-side for dynamic tool selection (`generateToolDecisionStep`), structured evidence synthesis & competing hypotheses (`synthesizeDecisionWithGemini`), and quality cross-checking (`verifyDecisionWithGemini`).
- **Deterministic Backend Operations (No AI):** Pre-LLM prompt-injection/out-of-scope guards, untrusted data sanitization, SSRF URL validation, hybrid FTS5 + TF-IDF RRF search, live HTTP probes (`/api/lab/probe/:service`), contradiction detection (`detectTelemetryContradictions`), `CitationGuard`, sandbox dry-run simulation, `scryptSync` session auth, CSRF protection, SHA-256 proposal hash verification, 5-point post-fix verification, and automatic snapshot rollback are deterministic TypeScript/SQLite code.
