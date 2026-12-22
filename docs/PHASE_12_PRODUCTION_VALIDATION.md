# Phase 12 — Production Validation and URL Boundary Hardening

## Changes in this phase

- Added a shared outbound URL validator for payment-provider endpoints. Provider requests now require HTTPS, reject embedded credentials/query strings/fragments, and restrict hostnames to the provider's registered domain (`khalti.com` or `esewa.com.np`). This blocks lookalike-host and arbitrary-host configuration mistakes that could disclose merchant credentials or enable server-side request forgery.
- Applied the provider URL validation to Khalti initiate/lookup, eSewa form action, and eSewa status verification.
- Added a shared `APP_BASE_URL` validator. Production redirects and payment return URLs now require a clean HTTPS origin; HTTP is allowed only for localhost during development.
- Payment initiation errors return a generic client-facing message instead of reflecting internal/provider exception text.
- Added regression tests for valid provider hosts, lookalike domains, non-HTTPS URLs, embedded credentials, query strings, and unsafe application base URLs.

## Local validation performed

- `npm test`: **39 passed, 0 failed**.
- `bash -n scripts/*.sh`: passed.
- ZIP integrity: checked before release packaging.
- Dependency installation was attempted but timed out in this environment. No lockfile was generated; ESLint, TypeScript, and Next.js production build remain unverified.

## Required external validation before production

1. Install dependencies in a network-enabled environment, review the dependency tree, generate and commit `package-lock.json`, and change CI from `npm install` to `npm ci`.
2. Run `npm run lint`, `npm run typecheck`, and `npm run build` with the exact Node.js version used by deployment.
3. Verify the configured production Khalti and eSewa endpoint hostnames against the merchant's current official integration documentation and run sandbox transactions.
4. Apply all active migrations to a disposable Supabase project and run `npm run db:security-audit`; perform two-tenant RLS tests.
5. Run realistic concurrency, load and soak tests against staging, including Redis outage behavior and provider timeout/retry behavior.
6. Complete encrypted backup verification and a timed restore drill; verify monitoring, alert routing, rollback and secret-rotation procedures.

## Release decision

**NOT APPROVED FOR PRODUCTION.** Phase 12 adds source-level URL boundary validation and regression tests. It does not establish that the deployed infrastructure, payment accounts, database policies, backups, or traffic capacity are correct. No zero-downtime or perfect-security guarantee is made.
