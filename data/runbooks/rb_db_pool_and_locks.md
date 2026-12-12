---
title: "Runbook: Database Connection Pool Exhaustion & Runaway Batch Locks"
company: "PlatformSRE"
breadcrumbs: ["SRE Runbooks", "Databases", "Connection Pools"]
source_url: "internal://runbooks/db-connection-exhaustion"
last_updated_iso: "2026-12-01"
---

# Database Connection Pool Exhaustion & Runaway Locks

## Symptoms
- Services fail with `FATAL: remaining connection slots are reserved`, `SQLSTATE 53300`, or `ERR_DB_POOL_EXHAUSTED`.
- `api-gateway` and `payment-api` surface HTTP 500/503 even if upstream external gateways are healthy.
- Can occur either after a deployment lowers `DB_POOL_MAX` below worker concurrency, OR when an upstream background job (`worker-billing`) holds long-running table locks across `transactions`.

## Root-Cause Differentiation (Avoid False Causation)
- Do NOT assume a recent frontend or API deployment caused the outage merely because timestamps are close.
- Run `db_diagnostic` to check `active_connections`, `max_connections`, and `blocking_locks`.
- If `blocking_locks > 0` and `worker-billing` holds locks longer than `LOCK_TIMEOUT_MS`, rolling back `checkout-web` or `payment-api` will NOT clear the lock!
- Remediate by terminating/draining the runaway `worker-billing` batch lock and restoring `DB_POOL_MAX` / `LOCK_TIMEOUT_MS` safely.
