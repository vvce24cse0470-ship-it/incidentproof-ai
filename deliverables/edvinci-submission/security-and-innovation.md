# Security & Technical Innovation

See also [../../docs/security.md](../../docs/security.md).

## Key Security Controls Implemented & Tested

1. **Prompt-Injection Defense & Telemetry Sanitization:** Pre-LLM guard blocks direct injection and approval-bypass prompts; `sanitizeUntrustedData` wraps logs in `<untrusted_log_data>` and neutralizes embedded directives.
2. **Strict Tool Allowlist & Schema Validation:** Only 15 allowlisted tools can execute; unknown tools, unexpected arguments, nested prototype-pollution keys (`__proto__`, `constructor`, `prototype`), write/DDL SQL statements, and path traversal (`..`) are rejected.
3. **Secret Protection & Error Sanitization:** `OPENROUTER_API_KEY`, `sk-or-*`, `GEMINI_API_KEY`, `REVIEWER_PASSCODE`, and credential keys are strictly redacted (`[REDACTED]`) across service configs, diffs, HTTP errors, audit logs, Markdown/PDF/CSV/JSON exports, and ZIP archives. `VITE_*` secret prefixes abort startup.
4. **SSRF Protection:** `validateSafeExternalUrl` blocks localhost, private RFC1918, link-local metadata (`169.254.169.254`), CGNAT (`100.64.0.0/10`), and non-HTTP(S) schemes.
5. **Cryptographic Human Approval Gate:** Enforces `HttpOnly` `scryptSync` session auth (`401`), CSRF origin/header validation (`403`), canonical SHA-256 `proposalHash` binding (`409`), TTL expiration (`410`), and atomic SQLite replay protection (`409`, verified under 3-way concurrent `Promise.all` load).
6. **Verified-Only Memory Isolation:** Only human-approved and post-fix verified resolutions (`verified_by_human = 1`) enter agent retrieval memory—preventing unverified hallucinations from poisoning future investigations.
7. **Free-Tier AI Policy Enforcement:** OpenRouter client explicitly permits only `openrouter/free` or `:free` models and prevents silent paid-model routing or fallback.
