# Phase 14 — Monitoring, dependency health, and recovery operations

## Implemented in this source release

- `GET /api/health` remains a lightweight unauthenticated process liveness probe. It must not be used as proof that external dependencies are healthy.
- `GET /api/health/ready` remains a configuration-presence check, not a connectivity test.
- `GET /api/health/dependencies` performs bounded reachability checks against Supabase PostgREST and Upstash Redis. It requires `Authorization: Bearer <HEALTHCHECK_TOKEN>`; the token must contain at least 32 characters. It returns only component booleans and never returns provider URLs, response bodies, or secret values.
- Middleware adds baseline browser security headers and production HSTS. HSTS is only emitted in production and applies to the current hostname (not subdomains).

## Monitor configuration

1. Generate a random `HEALTHCHECK_TOKEN` of at least 32 characters and store it in the hosting secrets manager. Never put it in a `NEXT_PUBLIC_*` variable.
2. Configure an external monitor to call `/api/health` for liveness and `/api/health/dependencies` with the bearer token for dependency health. Store the token in the monitor's secret store, not in a URL or query parameter.
3. Alert on sustained non-200 dependency health, elevated 5xx rate, p95/p99 latency, database connection saturation, payment reconciliation failures, and stale notification jobs.
4. Keep alert payloads free of authorization headers, cookies, payment data, customer data, and raw provider responses.
5. Configure the hosting provider's autoscaling, CDN/WAF, request limits, and deployment rollback separately. This repository cannot activate those account-level controls.

## Recovery and rollback

- Keep the previous immutable deployment artifact available. Roll back application code through the hosting provider's deployment controls.
- Do not automatically roll back database migrations. Review migration compatibility and use a tested forward-fix or a controlled restore to an isolated target.
- Run a scheduled backup, validate its checksum/decryption/archive, and perform periodic isolated restore drills. Record measured recovery time and recovered data point; do not advertise RTO/RPO until drills support those values.

## Validation limits

The repository tests validate source-level invariants only. They do not prove live Supabase/Redis availability, hosting autoscaling, alert delivery, CDN/WAF behavior, payment-provider uptime, database failover, or backup restoration. Complete `npm ci`, lint, typecheck, build, staging checks, load tests, and a real isolated restore drill before production approval.
