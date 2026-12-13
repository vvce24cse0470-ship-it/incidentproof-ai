# IncidentProof AI — Testing & Validation Guide

## 1. Test Commands (Windows PowerShell)

```powershell
# 1. TypeScript static typecheck
npm run lint

# 2. Full unit, security, OpenRouter mocked HTTP & API integration suite
npm test

# 3. Deterministic benchmark + Adversarial Judge Scenarios A-E (no API key needed)
npm run benchmark:deterministic

# 4. Full 13-case benchmark via local mocked-OpenRouter HTTP harness (no API key needed)
npm run benchmark:mocked

# 5. Limited 4-case live OpenRouter smoke test (requires OPENROUTER_API_KEY)
npm run benchmark:smoke

# 6. Full 13-case benchmark (requires OPENROUTER_API_KEY for live cases)
npm run benchmark

# 7. Production frontend bundle check (React.lazy + dynamic jsPDF; zero >500kB chunk warnings)
npm run build
```

Both `benchmark:deterministic` and `benchmark:mocked` write machine-readable JSON and human-readable Markdown artifacts to `reports/benchmark-<mode>.json` and `reports/benchmark-<mode>.md`.

## 2. Test Coverage Matrix

### A. OpenRouter Provider Tests (`server/tests/openrouter_tests.ts`)
- Startup validation (`AI_PROVIDER=openrouter`, `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL=openrouter/free`) and OpenAI tool schema conversion.
- Missing `OPENROUTER_API_KEY` handling (`auth_error`) and `401/403` error classification with zero API key leakage.
- Free-model policy enforcement (`openrouter/free` and `:free` allowed; paid models like `openai/gpt-4o` rejected at startup and runtime) + invalid model `404` classification.
- Free-model rate-limit (`429`) bounded retry + `503` provider-unavailable classification + verification of **no automatic fallback to Gemini**.
- Structured JSON parsing, `response_format` HTTP 400 fallback for free models, malformed JSON (`invalid_model_output`), empty responses, and simulated failure modes.
- Tool calling validation: single/multiple tool calls, non-allowlisted tool rejection, unexpected argument key rejection, nested prototype-pollution blocking, and write-SQL rejection.
- OpenAI `tool_calls` / `tool_call_id` conversation round trip, `AbortSignal` timeout handling, `web_search_public` non-fabrication, and full 2-turn mocked OpenRouter HTTP investigation + approval gate execution.

### B. Security & Safety Tests (`server/tests/run_tests.ts`)
- Pre-LLM prompt-injection guard (`checkPreLlmShortCircuit`, `detectPromptInjection`) and multi-intent neutralization.
- Malicious log injection neutralization (`<untrusted_log_data>`, `[FILTERED_DIRECTIVE]`).
- Secret redaction (`[REDACTED]`, `sk-or-*`, `AIza*`, `SYNTHETIC_PLACEHOLDER_DO_NOT_USE`) across config, diffs, HTTP responses, ZIP export, and error messages.
- Path traversal blocking (`../../etc/passwd`, `../.env`).
- SSRF guard (`validateSafeExternalUrl`) blocking loopback, RFC1918, metadata (`169.254.169.254`), CGNAT, and non-HTTP schemes.
- Approval gate enforcement: unauthenticated `401`, missing CSRF `403`, tampered `proposalHash` `409`, expired TTL `410`, duplicate replay `409`, and 3-way concurrent `Promise.all` race-condition test (`[200, 409, 409]`).

### C. Investigation, Lab & Adversarial Judge Tests (`server/agent/evaluator.ts`, `server/tests/run_tests.ts`)
- Hybrid RAG indexing (`774` docs, `4,830` chunks) + FTS5 BM25 + TF-IDF Cosine RRF deduplication.
- All 11 Incident Lab failure scenarios (including `memory_pressure`), HTTP `/api/lab/probe/:service` status verification, and `13/13` mocked-OpenRouter end-to-end benchmark execution.
- Non-mutating sandbox dry-run (`validateAndDryRunRemediation`), 5-point post-fix verification, automatic rollback (`rolled_back`), simulated rollback failure (`rollback_failed`), and multi-service snapshot rollback (`payment-api`, `api-gateway`).
- Cross-tool contradiction detection (`CONTRA-EDGE-VS-CORE`, `CONTRA-DEPLOY-VS-DBLOCK`) and verified-only memory isolation.
- Adversarial Judge Mode Scenarios **A–E** (`5/5` passed) and SQLite WAL close/reopen startup recovery (`recoverInterruptedWorkflows`).
