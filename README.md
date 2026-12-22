# SMART DINE AI v1.0 — integration workspace

This workspace combines the Starter foundation with kitchen workflow, staff requests, Khalti/eSewa payment, inventory, and expense modules.

**Status: integration build; not production-certified.** The original Starter archive contains only migration `0001_initial.sql`; original historical migrations `0002`–`0006` were not supplied. The executable v1.0 migrations below are new schema ports, not recovered historical migrations. Legacy feature migrations are archived under `supabase/legacy_migrations_unapplied/` and must not be applied to this schema.

## Stack
- Next.js 15 / React 19 / TypeScript
- Supabase Auth, PostgreSQL, RLS and Realtime
- Khalti and eSewa server-side payment integrations

## Local setup
1. Use Node.js 20+.
2. Copy `.env.example` to `.env.local` and configure the Supabase URL and anon key.
3. For a **disposable test Supabase project**, apply the migrations in this exact order:
   - `supabase/migrations/0001_initial.sql`
   - `supabase/migrations/0002_payment_security_and_schema_port.sql`
   - `supabase/migrations/0003_feature_schema_port.sql`
4. Set `SUPABASE_SERVICE_ROLE_KEY` only as a server-side secret. Never expose it through a `NEXT_PUBLIC_*` variable.
5. Install dependencies with `npm ci` when a lockfile is supplied, otherwise `npm install`.
6. Run `npm run dev`.

Do not apply these migrations to a live or shared database until they have been reviewed and validated in a disposable project. Do not enable public QR ordering or real payments until the missing guest ordering/session flow, provider sandbox checks, and operational safeguards are completed.

## Validation and operations
See `docs/audit/INTEGRATION_STATUS.md` and `docs/PRODUCTION_CHECKLIST.md` for known gaps, migration caveats, payment security controls, and the required release sequence. No successful typecheck, lint, production build, live database migration, provider sandbox test, load test, or backup restore drill has been established in this environment.

## Public QR ordering (phase 2)

The customer storefront at `/r/[slug]?token=<table-qr-token>` now supports menu browsing, cart management and guest order placement. See `docs/PUBLIC_QR_ORDERING.md` for QR token rotation, rate limiting, required environment variables and staging validation. Apply Supabase migration `0004_public_qr_ordering.sql` after the existing v1.0 migrations.

Backup and disaster recovery scripts/runbook are in `scripts/` and `docs/BACKUP_AND_RECOVERY.md`. They require operator-provided Postgres, age and optional rclone configuration; they do not configure managed Supabase PITR or scheduling automatically.


### Latest update: guest order tracking

Apply `supabase/migrations/0005_guest_order_tracking.sql` after migrations 0001–0004. Customers can view order progress from the confirmation screen; status refreshes every five seconds. Browser alerts are optional and only work while the page is open. See `docs/PUBLIC_QR_ORDERING.md` for security details and `docs/RELEASE_CHECKLIST.md` for validation steps.


## Customer experience add-on

See `docs/CUSTOMER_EXPERIENCE.md` for offers, verified reviews, printable receipts, browser-local recent order history, migration instructions, and current limitations. Apply migration `0006_customer_experience.sql` after `0001`–`0005`. Offer codes are display-only in this release and do not change order totals.


## Customer experience add-on
See `docs/CUSTOMER_EXPERIENCE.md` for offers, verified reviews, printable receipts, browser-local recent order history, migration instructions, and current limitations. Apply migration `0006_customer_experience.sql` after `0001`–`0005`. Offer codes are display-only and do not change order totals.

## Business intelligence

The manager dashboard includes `/manager/analytics` for paid sales trends, top menu items, low-stock alerts, recorded expenses and a transparent historical-average outlook. Apply `supabase/migrations/0007_business_intelligence.sql` after migrations `0001`–`0006`. See `docs/BUSINESS_INTELLIGENCE.md` for metric definitions, security and limitations. Forecasts are directional historical averages, not machine-learning predictions or guaranteed profit estimates.
## Automation Engine

See `docs/AUTOMATION_ENGINE.md` and apply migration `0008_automation_engine.sql` after the previous migrations. Recipe mappings must be configured before automatic stock consumption is enabled.


## Notifications & scheduled automation
See `docs/NOTIFICATIONS_AND_AUTOMATION.md`. Apply migration `0009_notification_automation.sql`, configure server-only provider credentials and `CRON_SECRET`, then schedule the protected notification worker.


## Production readiness audit (latest)
See `docs/PRODUCTION_READINESS_AUDIT.md`. The integration remains **not production-approved**: dependency installation timed out, full typecheck/lint/build and live database/provider tests are outstanding.

## Phase 5 security hardening
Migration `0012_tenant_rbac_lockdown.sql` removes broad direct-write access from authenticated restaurant members on core tenant tables and limits payment/audit reads to owners and managers. Apply it only after testing the complete migration chain in a disposable Supabase project. See `docs/PHASE_5_SECURITY_SCALABILITY.md` and the Phase 5 section of `docs/RELEASE_CHECKLIST.md`. Static checks do not replace live PostgreSQL/RLS role-matrix tests.

## Phase 11 — reliability and callback hardening

See `docs/PHASE_11_RELIABILITY_AND_CALLBACK_HARDENING.md`. eSewa callback Base64/UTF-8/JSON decoding is strict and bounded, and Khalti initiation/lookup requests use a 10-second timeout. These source-level changes do not replace provider sandbox checks, live database/RLS validation, load testing, or a restore drill. The project remains **not approved for production** until the release gates are completed.

## Phase 12 — Production validation and URL boundary hardening

Phase 12 restricts payment-provider endpoints to HTTPS hosts under the expected Khalti/eSewa domains, validates `APP_BASE_URL` as a clean origin, and avoids exposing internal payment initiation exception messages. See `docs/PHASE_12_PRODUCTION_VALIDATION.md` for test results and mandatory external release gates. The release remains **not approved for production** until dependency installation, lint/typecheck/build, live staging, database, load, payment, and restore validation are completed.


## Phase 13 — Disaster recovery safeguards

See `docs/PHASE_13_DISASTER_RECOVERY.md` for backup-runner preflight, encrypted backup validation, restore target-host confirmation, and the required staging restore drill. Run `npm run backup:preflight` on the dedicated backup runner. A successful local check is not evidence that live backups or restores are configured.

## Phase 14 — Monitoring and recovery operations

Phase 14 adds an authenticated dependency health endpoint for Supabase PostgREST and Upstash Redis, bounded probe timeouts, and baseline browser security headers. Configure a server-only `HEALTHCHECK_TOKEN` (at least 32 random characters) before using `/api/health/dependencies`. See `docs/PHASE_14_MONITORING_AND_RECOVERY.md`. The endpoint does not validate payment providers, database write permissions, autoscaling, alert delivery, or backup restoration; production approval remains blocked until external release gates pass.

## Phase 15 — Performance and scalability safeguards

Phase 15 reuses the server-side Supabase admin client per warm process, makes the Upstash fixed-window increment/expiry atomic with one Redis Lua command, and adds a guarded k6 staging load profile. See `docs/PHASE_15_PERFORMANCE_AND_SCALABILITY.md`. The load profile is read-only and does not prove order/payment throughput; no live load test has been run in this environment. Run `npm run loadtest` only against an owned HTTPS staging hostname explicitly listed in `LOAD_TEST_ALLOWED_HOSTS` with `ALLOW_LOAD_TEST=true`.

## Phase 17 — release engineering gate

Phase 17 adds `npm run release:preflight` (fail-closed production workspace checks) and `npm run release:manifest` (SHA-256 checksums for release files). A reviewed `package-lock.json` is mandatory before a production release; this source archive does not include one because dependency installation timed out in the build environment. See `docs/PHASE_17_RELEASE_ENGINEERING.md`. The application remains **not production-approved** until reproducible install, lint, typecheck, build, staging/database/payment/load and backup-restore gates are completed.

## Phase 19 — staging acceptance

The staging smoke probe now rejects non-origin/insecure targets and redirects, and validates JSON, request correlation, security and no-store headers for liveness/readiness endpoints. Run it only against an owned HTTPS staging deployment: `STAGING_BASE_URL=https://your-owned-staging-host.example npm run staging:smoke`. See `docs/PHASE_19_STAGING_ACCEPTANCE.md`. This probe does not certify database isolation, payments, load capacity or backup recovery.

## Phase 50 — Final Security Hardening & Production Readiness Audit

Phase 50 consolidates production HSTS policy, adds a cross-domain policy header, disables caching for API responses, and adds regression tests for release/security invariants. See `docs/PHASE_50_PRODUCTION_HARDENING.md` for the exact changes and the remaining external staging acceptance requirements. This phase does not deploy the application or apply database migrations.
