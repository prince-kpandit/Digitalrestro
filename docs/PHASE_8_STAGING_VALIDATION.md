# Phase 8 — Staging Validation Handoff

## Added in this phase

- `npm run staging:smoke` checks the deployed staging liveness and readiness endpoints.
- The smoke script requires an HTTPS base URL, rejects embedded URL credentials, uses bounded connection/request timeouts, and discards response bodies so application output cannot accidentally disclose data.
- The script reports HTTP status only. A passing result proves only that the two HTTP endpoints respond successfully; it is not a substitute for integration or security testing.

## Run against a real staging deployment

```bash
STAGING_BASE_URL=https://your-staging-host.example npm run staging:smoke
```

Do not put API keys, passwords, or tokens in `STAGING_BASE_URL`. Configure application secrets only in the hosting provider's encrypted environment-variable store.

## Checks performed in this environment

- `npm test`: run after Phase 8 changes; result recorded in the handoff supplied with the ZIP.
- `bash -n scripts/*.sh`: shell syntax validation.
- `node --check test/*.mjs`: test-file syntax validation.
- ZIP integrity: validate the delivered archive with `unzip -t`.
- Dependency installation was attempted to create/resolve the dependency lockfile, but the package registry operation timed out. Therefore no lockfile was generated and ESLint, full TypeScript checking, and the Next.js production build remain unverified.

## Required external staging evidence

1. Generate and commit `package-lock.json` in a networked, trusted environment; then change CI installation to `npm ci`.
2. Run lint, typecheck, and production build on the exact release commit.
3. Apply migrations `0001`–`0012` to a disposable Supabase staging project.
4. Test two or more restaurants with Owner, Manager, Staff, and Kitchen accounts; verify cross-tenant reads and writes are denied.
5. Exercise Khalti/eSewa sandbox success, invalid signature, amount mismatch, duplicate callback, replay, timeout, and provider outage paths.
6. Run concurrent QR-order/payment load tests, including Redis unavailable behavior.
7. Restore a backup into a separate disposable database, compare critical row counts, and run post-restore application checks.
8. Verify uptime/alert delivery, hosting secrets, rollback, and recovery procedures.

## Release decision

**NOT APPROVED FOR PRODUCTION.** No live staging URL, Supabase project, payment sandbox credentials, or production host was provided in this environment. The staging smoke script is prepared but has not been run against a live deployment.
