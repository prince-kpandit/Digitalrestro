# Phase 7 — Final Release Audit

## Changes in this phase

- Added a checked-in ESLint configuration using the Next.js Core Web Vitals and TypeScript rule sets.
- Added `npm run lint` and wired lint into the GitHub Actions quality gate.
- Added release-audit tests that guard the lint configuration and CI quality-gate commands.
- Kept production readiness claims conservative: source-level tests do not replace provider, database, load, or restore testing.

## Checks performed in the build environment

- `npm test`: passed (18 tests expected after Phase 7 additions; run result is recorded in the release handoff).
- `bash -n scripts/*.sh`: must pass before release.
- `node --check test/*.mjs`: must pass before release.
- ZIP integrity: must pass after packaging.

## Outstanding release blockers

1. Dependency installation timed out in this environment. No dependency lockfile could be generated or verified. Generate and commit `package-lock.json` using a trusted networked environment, then change CI from `npm install` to `npm ci`.
2. Because dependencies were unavailable, ESLint, full TypeScript typecheck, and `next build` were not executed here.
3. Apply migrations `0001`–`0012` to a disposable staging Supabase project and verify migration success, RLS behavior, and Owner/Manager/Staff/Kitchen access across at least two restaurants.
4. Run Khalti and eSewa sandbox flows, including invalid signatures, mismatched amounts, duplicate callbacks, replay attempts, timeout and provider outage cases.
5. Perform realistic concurrent QR-order/payment load tests and verify Redis rate-limit behavior under Redis outage.
6. Perform a backup restore drill into a separate disposable database; compare row counts and run application smoke tests.
7. Verify alert delivery, uptime checks, rollback procedure, and hosting-provider environment configuration.

## Release decision

**NOT APPROVED FOR PRODUCTION.** The code archive and local source-level tests cannot prove live database isolation, payment-provider correctness, production build success, traffic capacity, or recoverability. Promote only the exact artifact that passes all outstanding staging and operational checks.
