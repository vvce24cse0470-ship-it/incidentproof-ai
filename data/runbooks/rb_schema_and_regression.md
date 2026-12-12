---
title: "Runbook: Database Schema Incompatibility & Deployment Code Regressions"
company: "PlatformSRE"
breadcrumbs: ["SRE Runbooks", "Deployments", "Schema & Rollbacks"]
source_url: "internal://runbooks/schema-and-deployment-regression"
last_updated_iso: "2026-12-01"
---

# Database Schema Incompatibility & Deployment Code Regressions

## Patterns
1. **Schema Mismatch (`ERR_DB_SCHEMA_MISMATCH`)**: Application code queries column `idempotency_key` before database migration `20261212_add_idempotency_key` completes. Do NOT run unreviewed destructive SQL in production. Safe remediation: apply non-destructive schema compatibility flag `USE_LEGACY_TX_PROJECTION=true` (or run verified additive migration in controlled lab) and verify read/write health.
2. **Deployment Code Regression (`ERR_PAYLOAD_PARSER_REGRESSION`)**: Release `v2.14.9` introduced a breaking payload parser (`ENABLE_V2_PAYLOAD_PARSER=true`) throwing `TypeError` on valid checkout payloads. Safe remediation: toggle `ENABLE_V2_PAYLOAD_PARSER=false` or roll back active version to `v2.14.7`.
