# Phase 6 — Deployment and Operations Hardening

## Health probes

- `GET /api/health` is a liveness probe. It confirms that the Next.js process can answer HTTP requests; it does not query Supabase or Redis.
- `GET /api/health/ready` is a configuration readiness probe. It returns `503` unless the required Supabase and Upstash environment variables are present. It does not prove provider/database connectivity.
- Do not expose environment values or detailed dependency errors through public health endpoints.

## Correlation IDs

Middleware generates a fresh UUID per request and returns it in `x-request-id`. The incoming client-supplied value is not trusted. Use this ID when correlating edge, application and provider logs. Never log authorization headers, cookies, payment payloads, API keys, or full customer/order records.

## Required production configuration

Set the following in the hosting provider's encrypted server-side environment configuration:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
- `UPSTASH_REDIS_REST_URL` (HTTPS only)
- `UPSTASH_REDIS_REST_TOKEN` (server-side only)
- Payment and notification credentials only when those integrations are enabled.

Run `scripts/preflight.sh` in the deployment environment. It prints variable names and presence only, never values.

## Deployment sequence

1. Deploy to a staging environment using a separate Supabase project and separate provider sandbox credentials.
2. Apply reviewed migrations in order; do not apply `legacy_migrations_unapplied`.
3. Verify owner, manager, staff and kitchen role behavior across two separate test restaurants.
4. Run unit tests, typecheck, lint and production build in CI.
5. Exercise QR ordering, payment initiation/verification, duplicate callbacks, notification retries and rate-limit behavior in staging.
6. Perform a backup and restore drill into a disposable target database. Verify row counts and application smoke tests.
7. Promote the exact tested artifact. Use a rolling/atomic deployment strategy supported by the hosting platform.
8. Keep the previous deployment available for rollback; database migrations must be backward-compatible with the rollback window.

## Monitoring and alerting

Configure external uptime checks for liveness and readiness separately. Alert on sustained 5xx rate, elevated p95/p99 latency, database connection exhaustion, Redis errors/rate-limit backend failures, payment verification failures, notification retry backlog, backup age, and failed backup checksum/replication. Route alerts to an actively monitored channel and document an on-call owner.

## Capacity and recovery

- Use a managed PostgreSQL pooler and set conservative application connection limits.
- Scale stateless Next.js instances horizontally; keep shared rate-limit state in Redis, not process memory.
- Set explicit request/body/time limits at the edge and provider.
- Load test with realistic menu, QR and checkout patterns before raising concurrency limits.
- Define and approve RPO/RTO targets. A backup is not considered validated until a restore drill succeeds.
- Do not claim zero downtime or guaranteed availability; test failure modes and document provider-specific limits.

## Release gate

A release is blocked until lockfile-based dependency installation, automated tests, lint, full typecheck, production build, staging integration tests, payment sandbox checks, load tests and a restore drill have all passed. The source ZIP alone cannot demonstrate those external checks.
