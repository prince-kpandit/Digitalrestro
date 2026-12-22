# Phase 17 — Release Engineering and Production Gate

## Added in this phase

- Added a fail-closed release preflight that requires Node.js 20+, a reviewed `package-lock.json`, installed dependencies, required project metadata, and no local root environment file.
- Added a SHA-256 release manifest generator. It excludes dependency/build directories, its own output directory, and common local environment-secret files.
- Exposed both operations as `npm run release:preflight` and `npm run release:manifest`.
- Kept production approval explicitly blocked until reproducible dependency installation and all application/infrastructure release gates are evidenced.

## Validation performed in this workspace

- `node --test test/*.test.mjs`: run against the checked-in repository tests.
- Shell syntax validation: run against all scripts.
- ZIP integrity: verified after packaging.
- Dependency installation was attempted but timed out in this environment. Consequently, no trustworthy `package-lock.json` was generated and `npm ci`, ESLint, TypeScript, and Next.js production build remain unverified.
- No live Supabase migration/RLS audit, Khalti/eSewa sandbox test, staging deployment, load/soak test, or backup restore drill was possible here.

## Mandatory release sequence

1. Generate a lockfile in a network-enabled, controlled environment (`npm install`), review the diff, and commit `package-lock.json`.
2. Run `npm ci` from that lockfile; never use a floating install in the production build pipeline.
3. Run `npm run release:preflight`, `npm run lint`, `npm test`, `npm run typecheck`, and `npm run build`.
4. Apply the full migration chain to a disposable Supabase project; execute the DB security audit with staging credentials and two-tenant fixtures.
5. Complete Khalti/eSewa sandbox initiation, callback, replay, wrong-amount, timeout, and reconciliation tests.
6. Deploy to owned staging, run smoke, controlled load/soak and Redis/database outage checks.
7. Verify independent encrypted backup and perform a restore drill to a separate database.
8. Confirm alert delivery, secret rotation, rollback, and incident ownership before production approval.

A passing repository test suite is not a live-service certification. Do not promise zero downtime, unlimited traffic, or perfect security.
