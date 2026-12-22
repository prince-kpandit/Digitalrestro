# Phase 3 — Performance and API abuse protection

## Changes in this release

- Added shared Redis rate limiting to both payment initiation routes and both provider verification callbacks, in addition to the existing public QR endpoints.
- The limiter now selects the client address only from a configurable, allow-listed proxy header (`RATE_LIMIT_IP_HEADER`). The default is `x-real-ip`; configure the value to a header overwritten by the trusted edge proxy. Do not expose the Node application directly while trusting client-supplied forwarding headers.
- Production requests fail closed when Redis credentials, a trusted client IP, or Redis itself is unavailable. Quota exhaustion returns HTTP 429; limiter infrastructure/configuration failure returns HTTP 503. This avoids falsely reporting a service outage as a user quota violation.
- Redis REST URLs must use HTTPS.
- Added migration `0011_performance_indexes.sql` with indexes for provider-reference lookups, tenant payment history, active kitchen queues, and tenant expense reports.
- Added a Node built-in test suite for important release/security invariants.

## Required deployment steps

1. Configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in the production secret store.
2. Set `RATE_LIMIT_IP_HEADER` to the canonical client-IP header overwritten by the trusted reverse proxy. The default `x-real-ip` is suitable only if the host overwrites it.
3. Confirm the application cannot be reached through an untrusted direct origin that bypasses the proxy.
4. Review and apply migration `0011_performance_indexes.sql` in staging, then inspect query plans and database load before production.
5. Run `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` in CI.
6. Exercise normal traffic, quota exhaustion (429), and Redis outage/misconfiguration (503) in staging. Confirm payment callbacks can be retried safely after temporary 503 responses.

## Test scope and limitations

`npm test` currently checks source-level release invariants. It is not a substitute for PostgreSQL integration tests, tenant-isolation tests against a live Supabase project, payment-provider sandbox tests, or load/soak tests. Those remain required before production launch.

Dependency installation and lockfile generation could not be completed in the build environment because the npm registry package metadata was unavailable. No lockfile has been fabricated. The production release is therefore still blocked on a successful dependency install and full CI pipeline.
