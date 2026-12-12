---
title: "Runbook: Expired Auth Signing Key (JWKS KID) & SAML Token Failures"
company: "PlatformSRE"
breadcrumbs: ["SRE Runbooks", "Identity & Auth", "Token Rotation"]
source_url: "internal://runbooks/expired-auth-token-jwks"
last_updated_iso: "2026-12-01"
---

# Expired Authentication Signing Key & Service Token Rejection

## Symptoms
- `payment-api` or `api-gateway` returns `HTTP 401` / `HTTP 500` with log signature `ERR_JWT_KID_EXPIRED` or `upstream_auth_401`.
- `auth-service` rotated `AUTH_JWKS_ACTIVE_KID` while downstream services still validate against or issue tokens signed with an expired `KID`.
- Database health and latency remain normal, ruling out DB outages.

## Remediation
- Synchronize `AUTH_JWKS_ACCEPTED_KID` / refresh service token cache in controlled configuration (`AUTH_KEY_REFRESH_REQUIRED=false`, update `AUTH_JWKS_KID` to match `auth-service` active key).
- Verify via `api_diagnostic` on `auth-service` and `payment-api` that HTTP 200 succeeds without token errors.
