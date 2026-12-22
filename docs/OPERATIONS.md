# Production operations runbook

This runbook describes controls that must be configured in the hosting, Supabase, Redis, and secrets-management accounts. Committing these instructions does not activate those services.

## Health checks and monitoring

- Configure the hosting platform's liveness/uptime probe to request `GET /api/health` over HTTPS. Expect HTTP 200 and `{ "status": "ok", "service": "smart-dine-ai" }`.
- The endpoint is intentionally a process-level liveness check. It does not prove that Supabase, Redis, or the email provider are reachable.
- Monitor application 5xx rate, p95/p99 latency, request volume, deployment restarts, database CPU/connections, slow queries, Redis errors, cash/counter payment reconciliation failures, and notification queue age.
- Alert on sustained elevated 5xx/latency, database connection saturation, Redis rate-limit failures, payment reconciliation mismatches, and notification jobs older than the agreed service target.
- Do not log authorization headers, cookies, payment secrets, full payment payloads, or customer personal data. Use correlation IDs and redacted provider references.

## Traffic and scaling

- Use the hosting platform's supported autoscaling and a managed CDN/WAF. Set explicit request body, execution duration, and concurrency limits at the edge/platform.
- Use Supabase's supported connection pooling for serverless deployments; size pool limits against the database plan rather than scaling app instances without a connection budget.
- Keep the Upstash Redis rate limiter configured in production. Public QR ordering endpoints use the shared Redis limiter and fail closed when Redis is unavailable or credentials are missing. Normal quota exhaustion returns 429; a limiter infrastructure/configuration failure returns 503. Legacy eSewa/Khalti online-payment routes are disabled and return HTTP 410. Monitor both responses and Redis availability. Configure `RATE_LIMIT_IP_HEADER` to a client-IP header that your trusted reverse proxy overwrites (default `x-real-ip`; Cloudflare deployments may use `cf-connecting-ip`). Never trust a client-supplied forwarding header when the application can be reached directly.
- The included k6 script currently exercises only the liveness endpoint and optionally the authenticated dependency-health endpoint; it is a smoke/load probe, not a representative application-capacity test. Before a capacity claim, add reviewed read-only menu and dashboard scenarios using staging data, then gradually increase concurrency while watching database saturation and error-rate thresholds.

## Backup and recovery

- Follow `BACKUP_AND_RECOVERY.md`. Store database URLs and age private identities only in a secrets manager; never commit them or put them in `NEXT_PUBLIC_*` variables.
- Schedule daily backups under a dedicated service account. Monitor both the scheduler exit status and the age of the newest verified off-site artifact.
- Keep backup storage separate from the primary database account, with versioning, restricted access, encryption, and deletion protection where supported.
- Restore only into a newly provisioned isolated staging database. Verify the checksum first; then run migrations/history checks, row-count comparisons, login, tenant isolation, QR order, payment ledger, inventory, and staff workflow smoke tests.
- Record measured restore time and the point-in-time represented by the restored data. Do not publish RPO/RTO claims until repeated drills demonstrate them.

## Deployment and rollback

1. Run `npm ci`, `npm run typecheck`, `npm run lint`, and `npm run build` in CI using the committed lockfile and approved Node version.
2. Apply reviewed SQL migrations to a disposable database, then staging. Never apply an unverified migration directly to production.
3. Deploy to staging and verify login, tenant isolation, QR ordering, cash and Pay at Counter order flows, staff-only payment confirmation, email verification/notifications, kitchen/staff workflows, notification queue, and `/api/health`. Online payment gateways, SMS, WhatsApp, phone OTP, and Twilio are intentionally disabled.
4. Deploy gradually if the host supports canary/rolling release. Watch error rate, latency, database connections, and payment reconciliation.
5. Keep the previous application artifact and documented database rollback/forward-fix plan. Database migrations may be irreversible; restoring a backup is a separate controlled recovery operation, not an automatic application rollback.


## Manually triggered staging checks

- The **Staging database security audit** workflow is read-only. Configure repository secrets `SUPABASE_STAGING_DB_URL` and `SUPABASE_STAGING_DB_HOST` with an isolated staging database URL and its exact hostname, then run the workflow manually. It checks RLS, client write grants, restricted RPC grants, tenant-table RLS, and payment replay catalog invariants.
- The **Staging HTTP smoke and health load probe** workflow requires repository variables `STAGING_BASE_URL` and `LOAD_TEST_ALLOWED_HOSTS`. Optionally configure `HEALTHCHECK_TOKEN` as a secret for dependency-health probes. The included k6 test is deliberately bounded to 10 virtual users and tests liveness (plus optional dependency reachability); it is not an application-capacity certification.
- Do not put database URLs, passwords, or tokens in chat, source files, or public variables. Use GitHub repository secrets. Only point these workflows at an isolated staging project.

## Current limitations

- No hosting provider, CDN/WAF, uptime monitor, alert destination, autoscaling policy, or Supabase PITR setting is configured by this repository.
- The health endpoint is liveness-only; dependency health needs external monitoring.
- The latest GitHub Actions run on `v1.0-validation-fix` passed `npm ci`, the full npm audit at high severity, operational shell/migration checks, 231 unit tests, TypeScript, ESLint, and the Next.js production build. The committed lockfile was generated on Node 22/npm 10.
- Backup and restore scripts have not been run against a real Supabase database; no real database backup or isolated restore drill has been performed.
- The database security and tenant-isolation SQL audits have not been run against staging. No authenticated two-tenant test, staging HTTP acceptance test, or authorized application load test has been completed.

## Authenticated dependency health (Phase 14)

Use `/api/health` for public liveness and `/api/health/ready` for required-configuration presence. For Supabase PostgREST and Upstash Redis reachability, configure a server-only `HEALTHCHECK_TOKEN` (at least 32 random characters) and call `/api/health/dependencies` with `Authorization: Bearer <token>`. The endpoint has bounded network timeouts and reports component booleans only. It does not test payment providers, database write permissions, queue processing, or backup recoverability. See `PHASE_14_MONITORING_AND_RECOVERY.md`.
