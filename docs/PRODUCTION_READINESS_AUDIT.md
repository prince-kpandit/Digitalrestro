# Smart Dine AI v1.0 — Production Readiness Audit

**Audit scope:** supplied integration workspace through migrations `0001`–`0009`, including QR ordering, guest tracking, customer experience, business intelligence, inventory automation, payments, and notification worker.

**Result: NOT APPROVED FOR PRODUCTION.** This audit performs static/source-level checks only. No live Supabase project, payment provider credentials, notification provider credentials, or production host were connected.

## Checks completed in this environment

- ZIP extraction and archive integrity: passed.
- TypeScript/TSX transpilation syntax check: 50 files, 0 syntax diagnostics.
- Migration inventory: `0001` through `0009` are present in the integration migration directory.
- Secret hygiene: `.env.example` contains placeholders; real provider credentials must be configured as server-side deployment secrets.
- Notification worker review: cron authentication now requires an explicit Bearer header and a minimum 32-character secret; comparison uses constant-time byte comparison.
- Daily reports: worker dispatch is email-only, matching the migration's daily-report enqueue condition.
- Delivery semantics: queue insertion is deduplicated, but external provider delivery is at-least-once. A worker crash after provider acceptance can still result in a duplicate on retry.

## Checks not completed / release blockers

1. `npm install` did not complete within the environment timeout. There is no committed package lockfile, so dependency resolution is not reproducible yet.
2. Full `npm run typecheck`, `npm run lint`, and `npm run build` are not verified. A global TypeScript invocation reports missing Next.js, React, Supabase, Node type packages because project dependencies are not installed; this is an environment/dependency failure, not a clean typecheck.
3. SQL migrations have not been applied to a disposable PostgreSQL/Supabase project. SQL syntax, migration ordering against actual platform extensions, RLS behavior, triggers, RPC grants, and rollback behavior remain unverified.
4. Khalti and eSewa sandbox initiation, callback verification, amount/currency matching, duplicate callbacks, timeout/retry, and refund/reconciliation flows remain untested.
5. Resend and Twilio sandbox delivery, sender verification, opt-in/consent, unsubscribe/opt-out, invalid recipient handling, provider rate limits, and delivery callbacks remain untested.
6. Load, stress, soak, and concurrency tests have not been run. No uptime or traffic-capacity guarantee can be made.
7. Backup scheduling, encryption key custody, off-site retention, and a full restore drill have not been executed. Supabase PITR must be configured separately where available.
8. Production observability, alert routing, incident response, WAF/CDN configuration, and deployment rollback have not been exercised.

## Required release sequence

1. Generate and commit a lockfile using the approved Node version; install with `npm ci` in CI.
2. Pass `npm run typecheck`, `npm run lint`, and `npm run build` in CI.
3. Apply migrations `0001`–`0009` to a fresh disposable Supabase project; run integration tests for RLS, RPC authorization, triggers, payment state changes, inventory deduction, and notification queue behavior.
4. Run Khalti/eSewa sandbox tests and Resend/Twilio test-destination tests.
5. Add delivery-level observability and operational alerting; define recipient consent and opt-out workflows before customer messaging.
6. Run concurrency/load tests with realistic restaurant, menu, order, and traffic volumes; tune database indexes, connection limits, and rate limits from measurements.
7. Configure automated encrypted backups and perform a documented restore drill.
8. Deploy to staging, run smoke tests, verify rollback, then conduct a limited pilot before general release.

## Known notification behavior

- Daily reports are email-only and currently send a dashboard pointer, not a PDF or financial statement.
- A job is considered sent when at least one recipient succeeds. Partial failures are recorded as a count, not as individual recipient delivery records.
- Retries are at-least-once; duplicate provider delivery remains possible after worker interruption.
- Customer order notifications are not enabled because verified customer contact details and consent are not part of the current guest-order schema.

Do not apply migrations to a live/shared database or enable real payments/notifications until the release blockers above are closed.

## Follow-up hardening applied in migration 0010

- Public QR menu, order creation, order status, offers, and review RPCs are now executable only by `service_role`. The Next.js API routes call these RPCs with the server-only admin client, so callers cannot bypass the application Redis rate limiter by invoking the Supabase RPC endpoint directly with an anonymous/authenticated key.
- Payment settlement now locks the order before the payment (consistent with payment-intent creation), refuses settlement for cancelled/closed orders or orders already paid through another intent, and preserves same-transaction idempotency.
- A partial unique index on `(provider, provider_transaction_id)` prevents concurrent reuse of the same provider transaction across payment intents. Migration intentionally aborts with a reconciliation message if duplicate historical transaction IDs are present.

**Important:** Migration 0010 is authored but has not been applied to a live or disposable Supabase database in this environment. Apply and test it in staging before production.

## Reliability phase implementation notes

- Added a non-caching `/api/health` liveness endpoint. It intentionally returns only service liveness and does not leak configuration or imply database dependency health.
- Hardened encrypted backup execution with restrictive permissions, an exclusive job lock, staged encrypted output, portable SHA-256 sidecars, optional off-site copy verification, and retention cleanup.
- Hardened restore to require explicit destructive acknowledgement, an existing readable age identity, a non-empty encrypted artifact, and a valid checksum sidecar before invoking `pg_restore`.
- Added `docs/OPERATIONS.md` covering monitoring, traffic scaling, backup/recovery, deployment, rollback, and current operational limitations.
- Local mocked command tests passed for backup creation, checksum validation, restore pipeline invocation, and tamper rejection. These tests do not validate PostgreSQL/Supabase behavior or real age cryptography.
