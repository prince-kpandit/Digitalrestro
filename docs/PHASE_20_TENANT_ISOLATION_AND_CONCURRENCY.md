# Phase 20 — Tenant Isolation & Payment Concurrency Gate

## Repository changes

- Added a read-only PostgreSQL catalog audit for tenant-scoped authenticated read policies across core restaurant tables.
- The audit verifies the unique provider transaction index and confirms payment settlement is executable only by `service_role`.
- Added `npm run db:tenant-audit`, which fails closed if `SUPABASE_DB_URL` or `psql` is unavailable.
- Added repository regression tests for the audit contract.

## Run on owned staging

```bash
SUPABASE_DB_URL='postgresql://…' npm run db:tenant-audit
```

Use a dedicated staging database after migrations `0001`–`0012`. The script is read-only. Do not paste database URLs or credentials into chat or commit them to source control.

## Required external validation still outstanding

1. Create two test restaurants and separate owner, manager, and staff accounts.
2. Verify each account cannot read the other restaurant's records through direct Supabase queries and application APIs.
3. Verify staff cannot read payment/audit records and cannot mutate core tables directly.
4. Submit concurrent settlement attempts for the same provider transaction in the payment sandbox; confirm exactly one settlement and safe idempotent retries.
5. Run concurrent order creation against staging and verify no duplicate orders from repeated idempotency keys.
6. Capture database query plans and latency under representative load.

The catalog audit cannot prove row-level behavior for real JWT identities or concurrency behavior by itself. No live database, payment, or load test is claimed by repository tests.

**Release status: NOT production-approved until the external checks above and the existing Phase 19/18 gates are completed.**
