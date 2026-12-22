# Smart Dine AI v1.0 release checklist

## Schema and database
- [ ] Confirm historical Starter migrations `0002`–`0006` never existed, or obtain and review them.
- [ ] Review and apply `0001_initial.sql`, `0002_payment_security_and_schema_port.sql`, and `0003_feature_schema_port.sql` in order on a disposable Supabase project.
- [ ] Verify composite tenant foreign keys, RLS policies, function grants, and SECURITY DEFINER search paths.
- [ ] Test two restaurants and a user with multiple memberships; verify cross-tenant access is denied.
- [ ] Verify Realtime publication and authenticated subscription behavior for orders and service requests.

## Application
- [ ] Install dependencies successfully.
- [ ] Run typecheck, lint, and production build with no errors.
- [ ] Test kitchen state transitions, duplicate idempotency keys, invalid transitions, and simultaneous actions.
- [ ] Test staff request role boundaries and concurrent updates.
- [ ] Test inventory stock-in/stock-out, insufficient-stock rejection, and concurrent deductions.

## Payments
- [ ] Confirm `SUPABASE_SERVICE_ROLE_KEY` exists only in server-side secret storage.
- [ ] Test Khalti and eSewa sandbox initiation and verified callback flows.
- [ ] Test wrong amount, currency, provider, reference, and transaction ID.
- [ ] Test callback replay, duplicate provider transaction IDs, and idempotent settlement.
- [ ] Implement reconciliation/refund workflows and payment failure alerts.

## Production operations
- [ ] Implement shared rate limiting, WAF/bot protections, and abuse monitoring.
- [ ] Implement and test the public guest QR order/session flow before exposing customer ordering.
- [ ] Configure PITR and independent encrypted backups; perform a restore drill.
- [ ] Add uptime, application, database, and payment monitoring/alerts.
- [ ] Run load, soak, and concurrency tests; validate autoscaling/connection pooling.
- [ ] Verify TLS, domain, secret rotation, deployment rollback, and incident response procedures.

Do not release until every applicable item is tested and signed off. Zero downtime and perfect security cannot be guaranteed.

## Guest order tracking release gate
- [ ] Apply `0005_guest_order_tracking.sql` after migrations 0001–0004.
- [ ] Verify a valid table QR token can track an order created for that table.
- [ ] Verify a different table's QR token cannot track the order.
- [ ] Verify a random/nonexistent order UUID returns 404 and no order data.
- [ ] Verify only public-safe fields are returned by the tracking RPC.
- [ ] Verify rate limiting and `Cache-Control: no-store` on tracking responses.
- [ ] Verify order state changes appear on the guest page and kitchen board.
- [ ] Verify browser alerts require explicit customer permission and explain they work only while the page is open.


## Customer experience add-on checks
- [ ] Apply migration `0006_customer_experience.sql` in staging after `0001`–`0005`.
- [ ] Confirm public offer RPC only returns active, in-date offers for the supplied table QR token.
- [ ] Confirm only owner/manager can create and list offers for their own restaurant.
- [ ] Confirm a review is rejected for another restaurant/table, a non-served order, or a second review.
- [ ] Confirm review text is bounded and public review reads are not exposed.
- [ ] Confirm receipt print layout and local history behavior on shared/tablet devices.
- [ ] Explain clearly that offer codes are informational and are not checkout discounts yet.


## Customer experience add-on checks
- [ ] Apply migration `0006_customer_experience.sql` in staging after `0001`–`0005`.
- [ ] Confirm public offer RPC only returns active, in-date offers for the supplied table QR token.
- [ ] Confirm only owner/manager can create and list offers for their own restaurant.
- [ ] Confirm reviews are rejected for another restaurant/table, non-served orders, or duplicate submissions.
- [ ] Confirm review text is bounded and public review reads are not exposed.
- [ ] Confirm receipt print layout and local history behavior on shared/tablet devices.
- [ ] Explain that offer codes are informational and are not checkout discounts yet.

## Phase 5 — tenant RBAC lockdown
- [ ] Review and apply `0012_tenant_rbac_lockdown.sql` in a disposable Supabase project after `0001`–`0011`.
- [ ] Verify authenticated users cannot directly insert/update/delete core tenant tables.
- [ ] Verify owner/manager can read payments and audit logs, while staff/kitchen cannot.
- [ ] Verify all active roles can read only their own restaurant's permitted operational records.
- [ ] Verify QR rotation, kitchen transitions, inventory RPCs, recipe mapping and offer/notification settings still work.
- [ ] Test two-tenant membership combinations, including users who belong to more than one restaurant.
- [ ] Confirm no deployment-specific setup workflow depends on direct writes revoked by migration `0012`.

## Phase 11 — callback and reliability checks
- [ ] Confirm malformed, non-canonical, oversized and invalid-UTF-8 eSewa callback payloads are rejected.
- [ ] Confirm valid eSewa sandbox callbacks still pass signature and independent status verification.
- [ ] Verify Khalti initiate/lookup timeout behavior against the provider sandbox and ensure pending payments remain reconcilable.
- [ ] Run lint, typecheck and production build after installing dependencies from a reviewed lockfile.
- [ ] Complete live Supabase role/RLS audit, load/soak tests, Redis outage behavior checks and a backup restore drill.
