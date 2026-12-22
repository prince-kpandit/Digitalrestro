# Phase 22 — Atomic Order Processing (Cash & Counter Only)

## Change
The public QR order API now calls `create_public_qr_order_with_payment_method`. The SQL function validates `cash | counter` and inserts `orders.payment_method` in the same database transaction as the order, table session, order items, and audit record. The previous second HTTP/database update has been removed.

## Retry behavior
The existing restaurant-scoped idempotency key and table row lock are retained. A retry returns the original order's payment method and payment state; it does not silently change the preference or create another order. All newly created orders remain `unpaid` regardless of selected method.

## Migration
Apply `supabase/migrations/0014_atomic_cash_counter_order.sql` after migrations 0001–0013. The application route requires this migration before deployment. No eSewa/Khalti online payment flow is enabled or required.

## Validation boundary
Repository tests can verify route-to-RPC wiring and SQL contract text. They do not execute PostgreSQL concurrency, RLS, or live Supabase behavior. Apply the migration in staging and run two concurrent requests with the same idempotency key before production approval.
