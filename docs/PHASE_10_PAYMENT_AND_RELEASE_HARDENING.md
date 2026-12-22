# Phase 10 — Payment Verification and Release Hardening

## Changes

- Added shared strict provider-response validation for Khalti callbacks: exact `pidx`, `Completed` status, exact expected amount in paisa, and safe positive integer checks.
- Added strict NPR amount parsing for eSewa callbacks. Malformed comma grouping, exponent notation, more than two decimal places, zero/negative values, and unsafe integer conversions are rejected.
- Applied the same eSewa amount parser to both the signed callback payload and the independent provider status response.
- Extended production preflight to reject HTTP `APP_BASE_URL`, Khalti development/sandbox endpoints, and eSewa RC sandbox endpoints when `NODE_ENV=production`.
- Added regression tests for payment validation contracts and production endpoint preflight behavior.

## Local checks

Run:

```bash
npm test
bash -n scripts/preflight.sh
npm run lint
npm run typecheck
npm run build
```

The first two checks do not require installing project dependencies. The remaining commands require dependencies installed from the package manifest.

## External validation still required

- `npm install` could not complete in the isolated build environment because npm registry access timed out. No lockfile was fabricated. Generate and review `package-lock.json` in a network-enabled environment, then change CI to `npm ci`.
- Run the eSewa and Khalti sandbox flows with merchant credentials and verify successful, failed, pending, mismatched-amount, and replayed callbacks.
- Run the database security audit and role matrix on a dedicated Supabase staging project.
- Run production build, staging smoke tests, load tests, and a real backup restore drill.

## Release decision

**NOT APPROVED FOR PRODUCTION.** Phase 10 adds source-level hardening and regression checks only. It does not prove live provider, database, hosting, load, or recovery behavior.
