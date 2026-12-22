# Phase 50 — Final Security Hardening & Production Readiness Audit

## Changes in this phase
- Consolidated production HSTS ownership in `next.config.ts`; middleware no longer emits a competing HSTS value.
- Kept HSTS at a one-year max-age without `includeSubDomains` or `preload`, because domain-wide HTTPS coverage has not been externally verified.
- Added `X-Permitted-Cross-Domain-Policies: none`.
- Added `Cache-Control: no-store, max-age=0` and `Pragma: no-cache` to API routes to reduce the risk of sensitive API responses being stored by browsers or intermediary caches.
- Added regression tests for the header policy, API cache policy, CI permissions, and release evidence requirements.
- No database migration is required; this phase changes application response policy and release verification only.

## Repository checks
Run:
- `npm test`
- `for file in scripts/*.sh; do bash -n "$file"; done`
- `npm run final:validate`

## External acceptance still required
This archive is **not production approved**. Before launch:
1. Restore a reviewed `package-lock.json`, install from it with `npm ci`, then run lint, typecheck and a production build.
2. Apply migrations 0001–0041 to a disposable/staging Supabase project in order; inspect RLS, grants, SECURITY DEFINER functions and query plans.
3. Verify actual response headers and API caching through the deployed HTTPS domain and its CDN/proxy.
4. Configure and test secrets, email provider, daily cron, rate-limit Redis, alerting and backups in protected hosting settings.
5. Complete a real encrypted backup restore drill and document RPO/RTO.
6. Run authorized peak-load and soak tests against staging, then verify rollback.
7. Complete staff/customer acceptance tests, including tenant boundaries and staff-confirmed payment status.

## Product constraints preserved
- Customer payment choices remain Cash and Pay at Counter only. Staff confirmation is required to mark payment received.
- Customer communications remain email-only. No SMS, WhatsApp, phone OTP, phone verification or Twilio.
- No production deployment or database mutation is performed by repository validation.

## Limitations
Static tests do not prove deployed headers, live RLS behavior, SQL migration success, CDN behavior, email delivery, cron execution, backup restorability, throughput, or zero downtime. No software can guarantee zero downtime or perfect security.
