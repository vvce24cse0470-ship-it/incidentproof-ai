---
title: "Runbook: Downstream Dependency Timeouts, Broken Dependencies & Intermittent Network Drops"
company: "PlatformSRE"
breadcrumbs: ["SRE Runbooks", "Reliability", "Timeouts & Circuit Breakers"]
source_url: "internal://runbooks/dependency-timeouts-network"
last_updated_iso: "2026-12-01"
---

# Downstream Dependency Timeouts, Broken Dependencies & Flaky Networks

## Patterns
1. **Timeout Mismatch**: Upstream `UPSTREAM_TIMEOUT_MS` is lower than downstream `stripe-adapter` p95 latency (`ERR_UPSTREAM_TIMEOUT_504`). Fix by raising timeout budget or enabling bounded async retry.
2. **Broken Hard Dependency**: `fraud-engine` is `down` and `FAIL_OPEN_ON_FRAUD_DOWN=false` causes `payment-api` to drop 100% of checkouts (`ERR_DEPENDENCY_UNAVAILABLE_503`). Safe degraded-mode remediation: switch `FAIL_OPEN_ON_FRAUD_DOWN=true` (for low-value orders under risk threshold) or restore `fraud-engine` health.
3. **Intermittent Network Flap**: `stripe-adapter` exhibits `20%-45%` transient `ECONNRESET` drops (`ERR_NET_FLAP_502`). Enabling `HTTP_RETRY_ATTEMPTS=3` + `CIRCUIT_BREAKER_FALLBACK=enabled` stabilizes effective client success rate while network team repairs packet loss.
4. **Rate-Limiter Burst Misconfiguration**: `api-gateway` sets `RATE_LIMIT_BURST` too low (`5` req/s), elevating 429/502 error rates despite healthy downstream services.
