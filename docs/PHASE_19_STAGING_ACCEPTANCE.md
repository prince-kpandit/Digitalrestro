# Phase 19 — Staging Acceptance & Operational Verification

## Repository changes

- Hardened `scripts/staging-smoke.sh` as a read-only HTTPS staging acceptance probe.
- The target must be a clean HTTPS origin; credentials, paths, query strings and fragments are rejected.
- Redirects are not followed. Network/TLS failures and non-200 health responses fail the check.
- Both liveness and readiness responses must provide JSON content type, a server-generated UUID `X-Request-ID`, `X-Content-Type-Options: nosniff`, and a `Cache-Control` policy containing `no-store`.
- Response bodies are discarded; the probe does not print tokens or application payloads.
- Added regression tests for unsafe target rejection and required response-header contracts.

## Run against owned staging only

```bash
STAGING_BASE_URL=https://your-owned-staging-host.example npm run staging:smoke
```

The readiness endpoint checks required configuration presence only. The liveness endpoint does not prove database or provider health. The authenticated dependency probe is separate and requires `HEALTHCHECK_TOKEN`.

## Validation boundaries

Repository-level tests do not execute the live staging host. This environment has no staging URL, Supabase credentials, Khalti/eSewa sandbox credentials, or backup target, so no live request, database migration, tenant-isolation test, payment transaction, load test, or restore drill is claimed.

**Status: NOT production-approved.** Complete the external gates in `docs/PHASE_18_INTEGRATION_VALIDATION.md` before release.
