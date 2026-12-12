# Security Summary

During this final security and reliability audit of IncidentProof AI, we eliminated all secret-like placeholder values in the synthetic Incident Lab, removed partial prefix leakage from configuration redaction, tightened evidence provenance filtering, enforced target-aware database and service state verification on snapshot rollbacks, and verified the full authenticated approval lifecycle across the live HTTP endpoints. All protections have been confirmed through automated integration and adversarial verification tests after our fixes.

**Highlights:**
- **Eliminated secret-like literals & prefix leakage:** Replaced credential-shaped synthetic baseline strings with an explicit `SYNTHETIC_PLACEHOLDER_DO_NOT_USE` marker, added automatic startup cleanup for any pre-existing database rows, and updated `redactSensitiveConfig` and `redactConfigDiff` so sensitive keys always output an exact `[REDACTED]` mask with zero exposed prefix characters.
- **Protected approval integrity & replay isolation:** Canonical SHA-256 proposal hashing binds approvals to exact action, target service, and patch parameters, while the HTTP route rejects unauthenticated calls (`401`), missing CSRF headers (`403`), modified hashes (`409`), expired tokens (`410`), and replayed approvals (`409`).
- **Evidence & rollback provenance:** Model-generated hypothesis evidence IDs and runbook paths are filtered strictly against executed, succeeded backend tool traces and read documents, and snapshot rollbacks independently verify both target service probes and restored database connections/locks/columns.

## PoC Verification

Each finding fixed in this audit was exercised directly in `server/tests/run_tests.ts` (`npm test`):

1. **Secret Non-Recoverability (`PASS [5]`, `PASS [10]`):** Verified `redactSensitiveConfig` returns `[REDACTED]` without substring exposure while keeping non-sensitive config (`PAYMENT_GATEWAY_MODE`, `AUTH_JWKS_ACTIVE_KID`, `TOKEN_TTL_SEC`), and confirmed `SYNTHETIC_PLACEHOLDER_DO_NOT_USE` and legacy credential prefixes are absent across `/api/lab/state`, `/api/lab/probe/payment-api`, `/api/investigations`, `/api/approvals`, and the generated project ZIP archive.
2. **Structured Root-Cause & Provenance Enforcement (`PASS [14]`):** Confirmed all 6 negative/positive evaluation checks pass—rejecting wrong root cause on the right service, keyword matches paired with unrelated documentation (Visa guide during payment outage), unsupported conclusions, wrong structured services hidden behind prose, and unresolved contradictions, while awarding `full` only when service structure, causal component, mechanism, and relevant tool telemetry align.
3. **Approval Lifecycle, Rollback & Fail-Safe Gates (`PASS [7]`, `PASS [8]`, `PASS [10]`, `PASS [11]`, `PASS [12]`):** Verified unauthenticated (`401`), missing-CSRF (`403`), hash-tampered (`409`), expired (`410`), and replayed (`409`) approval requests fail safely; verified multi-service rollback (`payment-api` and `api-gateway`) restores pre-fix probes and DB state; verified SSRF host/scheme blocking, prototype-pollution key rejection, and `failed_safely` handling on quota/timeout/malformed model outputs.
