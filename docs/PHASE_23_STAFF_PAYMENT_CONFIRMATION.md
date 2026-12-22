# Phase 23 — Staff Cash/Counter Payment Confirmation

## Implemented
- Added `POST /api/staff/payments/confirm`.
- Only active `owner`, `manager`, and `staff` memberships may confirm; `kitchen` is excluded.
- Database RPC rechecks `auth.uid()`, tenant membership and role, and locks the order row.
- Only `cash` and `counter` are accepted, and the method must match the guest's stored preference.
- Payment row creation, order transition to `paid`, and audit-log insertion happen in one PostgreSQL transaction.
- Already-paid orders and reused idempotency keys cannot create a second settlement.
- The payment record stores the amount/currency from the locked order, not client-submitted values.
- Optional counter reference is length-bounded. Digital payment remains a physical counter workflow; no online gateway or sandbox is enabled.

## Migration
Apply `supabase/migrations/0015_staff_cash_counter_payment_confirmation.sql` after migration 0014.

## Validation
Repository tests cover route role checks, accepted methods, database authorization, transaction/audit behavior, and duplicate protection. These are source-level regression tests, not a live PostgreSQL execution.

## Remaining release checks
- Apply migration to a disposable/staging Supabase database and test owner, manager, staff, kitchen, inactive member, cross-tenant, duplicate and concurrent requests.
- Connect the staff confirmation endpoint to the production staff order/payment screen and perform end-to-end acceptance.
- Run lint, typecheck and production build with the reviewed lockfile/dependencies.
- Do not deploy until staging database tests and full release preflight pass.

No production deployment or live database mutation was performed.
