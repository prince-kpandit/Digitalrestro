# Phase 11 — Reliability and Callback Hardening

## Implemented in this phase

- eSewa callback payloads are decoded through a strict helper before JSON parsing. The helper rejects malformed/non-canonical Base64, invalid UTF-8, non-object JSON, and payloads beyond the encoded/decoded size bounds.
- Khalti initiation and lookup HTTP requests now have a 10-second abort timeout so a slow/unresponsive provider cannot hold an application request open indefinitely.
- Added regression tests for valid and malformed eSewa callback encodings, provider timeout configuration, and use of the strict decoder in the callback route.

## Local validation

- `npm test`: 35 tests passed.
- `bash -n scripts/*.sh`: all five shell scripts passed syntax validation.

The project dependencies were not installed in this workspace (there is no `node_modules` directory or lockfile), so ESLint, TypeScript, and the Next.js production build were not run here. Do not interpret the passing Node tests as a successful production build.

## External validation still required

- Run `npm install` in a network-enabled environment, review and commit a lockfile, then change CI to `npm ci`.
- Run lint, typecheck, and production build with the actual deployment Node version.
- Run eSewa and Khalti sandbox transactions, including pending, failed, wrong amount, invalid signature, replay and provider timeout cases.
- Apply the full migration chain to a disposable Supabase project and execute the database role/RLS audit.
- Run realistic load/soak/concurrency tests, observe Redis rate-limiter behavior during an outage, and complete a backup restore drill.

## Release decision

**NOT APPROVED FOR PRODUCTION.** Phase 11 adds source-level callback input hardening and bounded Khalti network calls. It does not prove live payment-provider, database, hosting, traffic, backup, or disaster-recovery behavior. Zero downtime and perfect security cannot be guaranteed.
