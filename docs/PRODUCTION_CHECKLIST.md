# Production readiness checklist

## Before database deployment
- [ ] Confirm the complete historical schema/migrations. The supplied Starter archive has `0001_initial.sql` only; the v1.0 port migrations do not replace missing historical migrations.
- [ ] Apply migrations to a disposable Supabase project first.
- [ ] Verify all foreign keys, PostgREST relationships, RLS policies, grants, and SECURITY DEFINER function search paths.
- [ ] Confirm `service_role` is never exposed to browser bundles, client logs, or public environment variables.
- [ ] Test explicit restaurant context for users belonging to multiple restaurants.

## Application checks
- [ ] `npm ci` (requires a committed, reviewed package lockfile)
- [ ] `npm test`
- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] Add automated unit/integration tests for role boundaries, cross-tenant IDs, idempotency, and concurrency.
- [ ] Configure Upstash Redis and a trusted proxy-overwritten `RATE_LIMIT_IP_HEADER`; verify 429 quota responses and 503 fail-closed behavior during Redis outage.
- [ ] Apply migration `0011_performance_indexes.sql` after reviewing query plans in staging.
- [ ] Add edge WAF/bot controls and abuse alerts; application rate limiting is not a substitute for edge protection.

## Payments
- [ ] Use production provider credentials only in server-side secret storage.
- [ ] Verify Khalti lookup status, pidx, amount, and transaction identity.
- [ ] Verify eSewa callback signature and independently query its status API.
- [ ] Test wrong amount/currency/reference, tampered callbacks, replayed callbacks, and reused provider transaction IDs.
- [ ] Implement reconciliation, refunds, chargeback/dispute handling, and operational alerts.
- [ ] Do not enable guest QR checkout until its narrow, abuse-resistant order/payment flow is implemented.

## Reliability and operations
- [ ] Enable managed database PITR and encrypted independent backups.
- [ ] Perform and document a restore drill.
- [ ] Add uptime, application error, database, and payment monitoring with alert routing.
- [ ] Run concurrency, load, and soak tests at expected peak traffic and a safety margin.
- [ ] Verify autoscaling/connection pooling, cache behavior, health checks, and rollback procedure.
- [ ] Confirm domain, TLS, secrets rotation, least-privilege access, and incident response contacts.

A release is production-ready only after every applicable item is tested and signed off. No software can guarantee zero downtime or perfect security.

## Public QR ordering and resilience additions
- [ ] Apply `0004_public_qr_ordering.sql` in staging and test tenant-safe QR menu resolution.
- [ ] Configure Upstash Redis REST credentials; verify public API 429 behavior and fail-closed behavior during Redis outage.
- [ ] Rotate table QR tokens through the owner/manager endpoint and confirm the previous QR is invalidated.
- [ ] Enable Supabase PITR and independent encrypted off-site backups.
- [ ] Schedule daily `scripts/backup-supabase.sh` and monitor freshness/replication.
- [ ] Complete a staging restore drill with measured RPO/RTO before launch.

## v1.0 reliability phase additions
- [ ] Configure a dedicated scheduler identity and run the encrypted backup job daily.
- [ ] Confirm the remote copy/check succeeds and object versioning/deletion protection are enabled.
- [ ] Alert on backup job failure, missing backup older than 26 hours, and unexpected artifact size changes.
- [ ] Restore a recent backup to an isolated staging project; record restore duration and row-count/smoke-test evidence.
- [ ] Configure the platform load balancer/uptime monitor to check `/api/health`; configure separate authenticated dependency monitoring for Supabase, Redis, payment providers, and notification providers.

## Phase 4: automated release gate
- [ ] Enable the `Quality Gate` GitHub Actions workflow and require it for merges.
- [ ] Generate, review, and commit `package-lock.json`; then replace CI `npm install` with `npm ci`.
- [ ] Configure a real staging Supabase project and apply migrations in order; CI placeholder values do not test database connectivity.
- [ ] Add provider sandbox secrets only in protected GitHub/Vercel environment settings; never commit them.
- [ ] Add real integration tests for RLS, multi-restaurant membership, provider callbacks, duplicate settlement, and concurrent orders.
- [ ] Complete a staging restore drill, payment sandbox run, and peak-load/soak test before production approval.
