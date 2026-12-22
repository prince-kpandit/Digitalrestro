# Phase 18 — System Integration Validation

## Repository-level work

Two-tenant isolation validation is a required staging gate, not yet executed.

- Added integration-contract regression tests for the public QR menu → order creation → order status workflow.
- Added payment callback contract checks requiring provider verification before the service-role settlement RPC.
- Added active migration-chain checks for contiguous migration numbering and core order/payment/RLS primitives.
- Added an explicit external-validation gate. These tests inspect repository contracts; they do not execute a database or payment provider.

## Validation status

- `npm test`: run in the provided Node.js environment; record the actual result in the release report.
- Live Supabase migration execution and RLS checks: NOT RUN (no staging database credentials).
- Two-tenant isolation with owner/manager/staff/customer fixtures: NOT RUN.
- payment sandbox: Khalti and eSewa initiation/callback/replay/amount-mismatch tests: NOT RUN.
- Staging deployment and HTTP smoke test: NOT RUN.
- Backup restore to a separate database: NOT RUN.
- Load/soak and dependency-outage tests: NOT RUN.
- TypeScript, ESLint and Next.js production build: NOT RUN unless dependencies are installed from a reviewed lockfile.

## Required before production

1. Create and review `package-lock.json` in a controlled network-enabled environment, then use `npm ci`.
2. Run lint, typecheck, production build and all automated tests.
3. Apply migrations 0001–0012 to a disposable Supabase project; run `npm run db:security-audit`.
4. Exercise two independent restaurant tenants and prove cross-tenant reads/writes are denied for every role.
5. Test both payment providers in their official sandbox, including duplicate callbacks, wrong amount/currency, invalid signatures and provider timeouts.
6. Deploy to owned HTTPS staging and run `npm run staging:smoke`.
7. Perform controlled load/soak tests and a full encrypted backup restore drill to a separate database.
8. Verify monitoring/alert delivery, secret rotation, rollback and incident ownership.

**Status: NOT production-approved.** Repository tests cannot certify live infrastructure, zero downtime, unlimited traffic or perfect security.
