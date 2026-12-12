---
title: "Runbook: Payment API HTTP 500 After Deployment (Misconfigured Gateway or Env Var)"
company: "PlatformSRE"
breadcrumbs: ["SRE Runbooks", "Payments", "Deployment Incidents"]
source_url: "internal://runbooks/payment-api-500-env-config"
last_updated_iso: "2026-12-01"
---

# Payment API HTTP 500 After Deployment

## Symptoms
- `payment-api` begins returning `HTTP 500 Internal Server Error` or `502 Bad Gateway` immediately following a production release.
- Downstream `checkout-web` and `api-gateway` report elevated 5xx rates on `/charge` and `/refund`.
- Application logs frequently reference invalid gateway URLs, mismatched `STRIPE_ADAPTER_MODE` (`staging` vs `production`), or strict credential validation failures (`ERR_PAY_CONFIG_500`, `ERR_GATEWAY_ENV_MISMATCH`).

## Investigation Steps
1. Inspect `service_health` for `payment-api` and dependent downstream services (`stripe-adapter`, `payment-db`, `auth-service`).
2. Search `payment-api` error logs via `log_investigator` around deployment time to separate configuration errors from database pool saturation or payload regressions.
3. Compare recent `deployment_history` configuration diffs before and after error onset.
4. Run read-only `api_diagnostic` probes against `/api/lab/probe/payment-api`.

## Safe Remediation & Verification
- Restore only the verified misconfigured environment key (e.g., `PAYMENT_GATEWAY_MODE=production` or `STRIPE_ADAPTER_URL=internal://stripe-adapter/v2`) using the Remediation Sandbox dry-run first.
- Verify preconditions: `stripe-adapter` must report `healthy` and `payment-db` active connections below 80%.
- Post-remediation check: `GET /api/lab/probe/payment-api` returns `HTTP 200` and synthetic error rate drops below 1%.
- Rollback strategy: revert `lab_config` snapshot to prior deployment state if error rate increases.
