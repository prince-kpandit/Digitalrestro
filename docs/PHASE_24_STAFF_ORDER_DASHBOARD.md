# Phase 24 — Staff Order Management Dashboard

## Delivered in this repository

- Added `/staff/orders` for active owner, manager, staff, and kitchen memberships in a single selected restaurant workspace.
- Added a navigation link from the existing Staff Service Desk.
- Reused the live order board and polling API; the board refreshes every five seconds while visible.
- Added payment preference, payment settlement state, currency, and order total visibility.
- Added accept, reject, prepare, ready, and served controls using the existing tenant-scoped transition RPC.
- Added cash / pay-at-counter confirmation controls for owner, manager, and staff roles. Kitchen-only members do not see the payment confirmation control; the server endpoint and SQL RPC remain the enforcement boundary.
- Added migration `0016_staff_order_dashboard_access.sql` to allow active `staff` membership to use the same row-locked, tenant-scoped, idempotent and audited order transition RPC. Online payment gateways remain disabled; digital payments are handled at the restaurant counter.

## Validation performed

- Repository automated tests: run with `node --test` (see release notes for result).
- Shell script syntax: run with `bash -n` for every `scripts/*.sh`.
- Migration numbering: active migrations are contiguous from `0001` through `0016`.
- ZIP integrity: verified with `unzip -t`.

## Not performed / release blockers

- Migration 0016 has not been applied to a live or staging Supabase database.
- No authenticated browser session was available to exercise the dashboard against real tenant data.
- No live PostgreSQL concurrency, RLS, or role-escalation test was performed.
- The archive does not include `package-lock.json` or installed `node_modules`; therefore dependency-backed lint, TypeScript, and Next.js production build cannot be certified from this environment.
- No deployment was attempted.

## Manual staging acceptance checklist

1. Apply migrations 0001–0016 to a disposable staging database and run the database security/tenant-isolation audits.
2. Verify an active staff member can accept/reject/advance orders only inside their own restaurant.
3. Verify kitchen role can advance orders but cannot confirm payment.
4. Verify owner/manager/staff can confirm only the selected cash/counter method and only once.
5. Verify an inactive member, cross-tenant order ID, customer session, and anonymous request are rejected.
6. Verify the dashboard refreshes after new orders and state changes, then test browser reconnect behavior.
7. Run lint, typecheck, production build, and end-to-end tests using the reviewed lockfile and installed dependencies.
