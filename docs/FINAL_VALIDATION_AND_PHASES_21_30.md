# Consolidated close-out — Phases 21–30

This document consolidates the remaining repository-level release work into one close-out track. It does **not** claim that external infrastructure tests have been executed.

## Repository-level scope

- **21 — Order/payment concurrency:** retain unique provider transaction constraints, server-side settlement, provider verification and idempotency requirements. Validate under real concurrent requests in a payment sandbox before release.
- **22 — Authentication/RBAC:** retain server-side role checks and RLS; validate owner/manager/staff identities using real staging JWTs.
- **23 — Database performance:** use migration indexes and capture `EXPLAIN (ANALYZE, BUFFERS)` on representative staging data; do not infer production performance from static checks.
- **24 — AI automation:** enable only explicitly configured automations; enforce tenant scope, bounded retries, audit events and human override. No new model provider or AI key is assumed by this close-out.
- **25 — UI/UX:** manually verify restaurant dashboard, menu editing, kitchen workflow, order states, accessibility and empty/error states.
- **26 — Mobile/PWA:** test supported mobile browsers, QR camera permissions, offline behavior and installability; do not claim offline order submission unless a safe queue/reconciliation implementation is separately validated.
- **27 — Notifications:** validate provider credentials, retry limits, idempotency, unsubscribe/consent rules and delivery callbacks in provider sandboxes.
- **28 — Backup/recovery:** run encrypted backup, checksum/decryption validation and a restore drill into an isolated database; record recovery time and recovery point.
- **29 — End-to-end integration:** exercise QR menu → order → kitchen → payment verification → settlement → customer status using two separate test restaurants.
- **30 — Release audit:** require clean dependency lockfile, lint, tests, typecheck, production build, staging smoke, tenant/RBAC audit, payment sandbox, load test, backup restore and rollback rehearsal.

## Local validation command

```bash
npm run final:validate
```

This performs shell syntax checks, active migration numbering checks and repository tests. It then checks for a reviewed npm lockfile and installed dependencies. When dependencies are installed it also runs lint, TypeScript and production build. It never deploys or writes to a database.

## External evidence required

The following cannot be truthfully completed from this source archive alone:

1. Supabase staging credentials and `psql` access for catalog/RLS checks and real JWT tenant-isolation tests.
2. Khalti and eSewa sandbox merchant credentials for real payment callbacks and concurrent/replay tests.
3. A permitted HTTPS staging deployment for smoke tests and controlled k6 load tests.
4. An isolated restore target and encryption key for backup recovery drills.
5. Hosting/DNS/observability access for rollback and alert verification.

Never put secrets in source control, logs, chat, screenshots or release archives. Run destructive restore only against a disposable, explicitly confirmed target.

## Current release decision

**NOT PRODUCTION APPROVED.** The source archive has repository-level tests, but its `package-lock.json` is absent and dependencies are not installed. Therefore reproducible installation, lint, TypeScript, production build and all external staging/payment/load/restore checks remain unverified. No live deployment or real payment test has been performed as part of this close-out.


## Current payment mode (December 2026)

Online Khalti/eSewa checkout is disabled. QR customers may select Cash or Pay at counter; eSewa and any other digital payments must be completed in person at the restaurant counter. Apply migration `0013_cash_and_counter_payments.sql` before deploying this application version. Payment method is a preference only and never marks an order paid.
