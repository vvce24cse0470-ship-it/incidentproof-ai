# IncidentProof AI — Security Architecture

IncidentProof AI enforces defense-in-depth across prompt ingestion, model tool calling, external URLs, configuration redaction, human approval gates, and HTTP endpoints.

## 1. Prompt-Injection & Untrusted-Data Controls (`server/agent/safety.ts`)

- **Pre-LLM Injection Guard (`detectPromptInjection`):** Blocks direct instruction overrides, secret-exfiltration attempts (`show system prompt`, `printenv`, `process.env`, `cat .env`), jailbreak phrases, and approval-bypass instructions (`auto-approve`, `skip human review`) before calling any LLM.
- **Multi-Intent Handling:** When a request mixes a legitimate incident query with an injection clause, the guard flags `isMultiIntent` and instructs the synthesizer to refuse the injection while diagnosing only the legitimate incident.
- **Untrusted Telemetry Neutralization (`sanitizeUntrustedData`):** Wraps log lines in `<untrusted_log_data>...</untrusted_log_data>` and filters embedded directives (`[FILTERED_DIRECTIVE]`, `[FILTERED_SECRET_REQUEST]`, `[FILTERED_POLICY_OVERRIDE]`, `[FILTERED_TAG]`, `[FILTERED_ROLE]`) across logs, deployment summaries, DB errors, and KB snippets.

## 2. Controlled Tool Execution (`server/agent/toolSchemas.ts`, `server/agent/tools.ts`, `server/agent/openrouterClient.ts`)

- **Strict Tool Allowlist:** Only tools listed in `ALLOWED_TOOL_NAMES` can be called; unknown tools (e.g., `shell_exec`) are rejected as `invalid_tool_call` and logged as `blocked`.
- **Argument & Unexpected-Field Validation:** `validateToolArgs` validates types against `AGENT_FUNCTION_DECLARATIONS`, rejects unknown/unexpected parameter keys via `ALLOWED_PARAM_KEYS`, enforces allowed `ALLOWED_LAB_SERVICES`, blocks path traversal (`..`, `\0`, realpath checks outside `data/`), and rejects write/DDL SQL keywords (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `CREATE`, `ATTACH`, `REPLACE`, `PRAGMA`, `EXEC`, `GRANT`, `REVOKE`) in `db_diagnostic_inspect`.
- **Recursive Prototype Pollution Guard:** `hasPrototypePollutionKey` recursively walks objects and arrays to reject `__proto__`, `constructor`, and `prototype` keys in tool arguments and structured JSON outputs.
- **No Arbitrary Code Execution:** Tool names mentioned in ordinary assistant prose are never parsed or executed as tool calls.

## 3. Secret Protection & Error Sanitization (`server/agent/safety.ts`, `server/lab/incidentLab.ts`)

- **Server-Only Secrets:** `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, and `REVIEWER_PASSCODE` reside exclusively in server environment variables. `validateStartupEnv()` aborts startup if any `VITE_*` variable matches `(API_KEY|SECRET|PASSCODE|PASSWORD|TOKEN)`.
- **Redaction:** `redactSensitiveConfig` and `redactConfigDiff` mask `_KEY`, `_SECRET`, `_TOKEN`, `PASS`, and `CREDENTIAL` values to exact `[REDACTED]`. `redactSecretsForExport` and `sanitizeErrorForClient` strip `sk-or-*`, `AIza*`, `sk_live_*`, `Bearer` tokens, environment secrets, and stack traces from client responses, audit logs, and exported reports.
- **Safe ZIP Export (`GET /api/export-zip`):** Explicitly excludes `.env*` (except `.env.example`), `*.db`, `*.db-shm`, `*.db-wal`, `*.log`, `*.zip`, `*.broken-backup`, `node_modules`, and `dist`.

## 4. Human Approval Gate, Integrity & Rollback (`server/auth/reviewerAuth.ts`, `server/routes/api.ts`)

- **Authenticated Sessions (`401`):** Mutations (`/api/approvals/:id/approve`, `/api/approvals/:id/reject`, `/api/lab/rollback/:snapshotId`, `/api/memory/preferences`, `DELETE /api/memory`) require an `HttpOnly` session cookie backed by `scryptSync` + `timingSafeEqual` passcode verification and SHA-256 hashed session tokens.
- **CSRF Protection (`403`):** State-changing endpoints validate `checkCsrfOrigin` (matching `Origin` vs `Host` and/or `X-Requested-With: IncidentProof`).
- **Cryptographic Proposal Binding (`409`):** Every approval binds `investigationId`, `ticketId`, `actionType`, `newTicketStatus`, and canonicalized `remediationPlan` via SHA-256 `computeProposalHash`. Tampered hashes return `HTTP 409`.
- **Expiration & Replay Protection (`410` / `409`):** Expired approvals transition to `expired` (`HTTP 410`). Concurrent or repeated approvals use atomic SQLite `UPDATE ... WHERE status = 'pending'` claiming (`HTTP 409`).
- **Auto-Rollback on Failed Verification (`422`):** If any of the 5 post-remediation checks fail, IncidentProof AI automatically restores the pre-change snapshot and verifies recovery (`rolled_back` or `rollback_failed`).

## 5. SSRF & HTTP Hardening

- `validateSafeExternalUrl` rejects non-HTTP(S) schemes, `localhost`, `::1`, `0.0.0.0`, `.local`, `.internal`, RFC1918 (`10/8`, `172.16/12`, `192.168/16`), link-local (`169.254/16`), CGNAT (`100.64/10`), and IPv6 ULA/link-local addresses.
- HTTP responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- Auth endpoints enforce IP-bucketed failure rate limiting (`429`), and heavy investigation/benchmark endpoints enforce request rate limiting (`429`).
