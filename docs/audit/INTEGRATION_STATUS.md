# Smart Dine AI v1.0 — Integration status (22 Dec 2026)

## What was merged
- Starter foundation retained: Next.js App Router, Supabase server client, tenant-aware starter schema, landing/setup/customer/manager workspaces, and `requireMembership` helper.
- v0.9 feature files merged: kitchen, staff, inventory/expenses, Khalti/eSewa payment routes and UI, provider helpers, and feature documentation.
- Historical v0.7–v0.10 SQL files are preserved under `supabase/legacy_migrations_unapplied/` for porting and review. They are intentionally **not** in the executable migration directory.

## Historical schema incompatibility (addressed by v1.0 port migrations)
The starter's executable `0001_initial.sql` defines:
- `restaurant_memberships` (not `restaurant_members`)
- `restaurant_tables` (not `tables`)
- `orders.state`, `payment_state`, `total_minor`, and `order_items.unit_price_minor`
- `audit_logs.actor_user_id`, `target_type`, and `target_id`

The v0.7–v0.10 feature migrations/routes expect a different legacy schema:
- `restaurant_members`, `tables`, `orders.status`, `order_items.unit_price`, and `audit_logs.user_id/entity_type/entity_id`
- The payment migration additionally assumes `orders.status` values and a separate payment-ledger shape.

This is not a harmless naming difference. The original v0.7–v0.10 migrations remain archived and must not be applied to the Starter database. The new v1.0 migrations below port the feature contracts to the Starter schema; they still require execution and verification against a real Supabase project.

## Critical security finding in the archived legacy implementation
`0009_payments_legacy.sql` grants `authenticated` users EXECUTE on `settle_verified_payment(...)`. The function checks only the payment ID/reference and payment state; it does not itself prove that a trusted provider verification occurred or that the caller is authorized. A browser-authenticated user could call the RPC directly and attempt to mark a payment paid. The new v1.0 payment migration replaces this design with service-role-only lookup/settlement RPCs and strict provider, amount, currency, reference, transaction ID, and replay checks. This is code-level remediation; live verification remains outstanding.

## Other required fixes before release
- The archived legacy SQL used arbitrary `LIMIT 1` tenant selection. The v1.0 port functions now take an explicit restaurant ID and validate membership/role for that tenant. Multi-restaurant workspace selection in the UI remains to be implemented; current helper deliberately rejects ambiguous membership.
- The customer-facing order/session creation flow must be implemented as narrowly scoped server/RPC operations; do not grant anonymous broad table access.
- Request-size checks and server-side validation were added to the modified authenticated POST routes. A shared production rate limiter and public/customer endpoint protections remain required.
- Add tests for cross-tenant access, role boundaries, duplicate requests, payment callback tampering/replay, and inventory concurrency.
- Configure managed database PITR plus independent encrypted backups and perform restore drills; add uptime/error monitoring and alerting.

## Validation status
This is an integration workspace, not a production-certified release. No Supabase project credentials, provider sandbox credentials, production domain, or deployment target were supplied. Database migrations, live payment callbacks, backups, load tests, and deployment health cannot be validated from ZIP files alone. Do not deploy this snapshot as a live customer system until the blockers above are closed and the release checklist passes.

## v1.0 hardening pass (22 Dec 2026)

### Changes made in this workspace
- Added `0002_payment_security_and_schema_port.sql` against the Starter schema. Payment intents now derive restaurant, amount, and currency from the locked order row; authenticated users cannot directly insert/update/delete payment ledger rows.
- Provider-reference lookup and payment settlement are service-role-only RPCs. Settlement checks provider, reference, exact amount, currency, transaction ID, pending state, and replay/idempotency conditions; it updates the order's `payment_state` only after verification.
- Added a server-only Supabase admin client. Khalti and eSewa callbacks now use it only for lookup/settlement after provider verification. eSewa callback signature comparison is timing-safe and the signed-field list is pinned.
- Added `0003_feature_schema_port.sql` for kitchen transitions, staff service requests, inventory, and expenses using the Starter schema names. Every privileged feature RPC receives an explicit restaurant ID and checks the caller's membership/role for that exact tenant.
- Updated feature API routes and pages to use `restaurant_memberships`, `restaurant_tables`, `orders.state`, and `order_items.item_name_snapshot` rather than legacy names. Request validation and content-length checks were added to the modified POST routes.

### Still blocking production
- The supplied Starter archive contains only `0001_initial.sql`; there are no original migrations `0002`–`0006`. Their historical data model and intended changes cannot be reconstructed with confidence from the supplied files. The current `0002`/`0003` are new v1.0 ports, not replacements for missing historical migrations.
- No PostgreSQL/Supabase instance was supplied. SQL migrations have not been applied or executed against a real database; policies, function privileges, publication settings, and generated PostgREST relationships still require live validation.
- Dependency installation timed out in this environment. `npm run typecheck`, lint, and production build therefore remain unverified.
- Customer QR ordering/session creation is not yet fully implemented as a narrowly scoped anonymous RPC. Payment initiation currently requires an authenticated restaurant member; a guest checkout/payment flow must be designed separately before public customer use.
- No real Khalti/eSewa sandbox credentials or callbacks were available. Provider sandbox tests, callback replay/tamper tests, and refund/reconciliation workflows remain outstanding.
- Add a production-grade shared rate limiter (for example Redis/Upstash), WAF/bot controls, request timeouts, and abuse monitoring before public launch. In-process limits are not sufficient across multiple server instances.
- Configure Supabase PITR, encrypted off-site backups, and complete restore drills; add uptime/error monitoring and alerts; perform concurrency/load testing before launch.

### Required validation sequence
1. Obtain and review the missing Starter migrations `0002`–`0006` or confirm from the original project owner that they never existed.
2. Apply migrations in a disposable Supabase project and run SQL/RLS tests, including cross-tenant IDs and multi-restaurant users.
3. Run `npm ci`, `npm run typecheck`, `npm run lint`, and `npm run build`; fix all failures.
4. Test payment initiation and provider callbacks in both sandbox environments, including wrong amount, wrong currency, wrong reference, duplicate callback, and reused transaction ID.
5. Test kitchen/staff/inventory RBAC and concurrent stock deductions; test restore from backup.
6. Complete load/soak tests and deployment health checks before any production traffic.
- Additional schema hardening: the baseline migration now declares composite unique keys required by its tenant-aware foreign keys. The v1.0 payment migration also removes direct authenticated writes to orders/order items (so clients cannot change order totals or `payment_state`), and restricts table/menu administration to owner/manager roles.
- Static validation completed: all 32 TypeScript/TSX files passed TypeScript transpilation/syntax parsing, and targeted static checks confirmed service-role-only payment settlement, direct payment/order write revocations, and explicit tenant parameters in feature RPCs. This is not a substitute for full typechecking or integration tests.


## v1.0 phase 2 — public QR ordering and resilience tooling

### Implemented in the workspace
- Added `0004_public_qr_ordering.sql`: random 192-bit per-table QR bearer tokens, public menu RPC with customer-safe fields, atomic guest-order RPC, server-derived pricing, item availability validation, idempotency, customer note storage, and owner/manager-only QR rotation. No broad anonymous table policies are added.
- Added guest storefront with category/item browsing, cart quantities, optional instructions, and order confirmation. Online guest payment, tax/service charge, modifiers and live order tracking are not included.
- Added server routes for public menu, guest order submission, and authenticated QR token rotation.
- Added shared Upstash Redis REST fixed-window rate limiting for public menu and order routes. Production requests fail closed if Redis is missing/unavailable.
- Added encrypted `pg_dump` backup and explicit destructive restore scripts plus an operations runbook. These scripts require operator configuration and do not enable Supabase PITR or schedule jobs automatically.

### Static validation
- TypeScript/TSX transpile syntax parsing: 37 files parsed, 0 syntax diagnostics.
- Full `tsc --noEmit` remains blocked because npm dependencies and type packages are not installed in this workspace.
- SQL migration has not been executed against PostgreSQL/Supabase; all RLS, grants, RPC behavior, and schema compatibility require staging verification.

### Remaining launch blockers
- Configure Supabase staging and apply migrations `0001`–`0004` in order.
- Configure Upstash Redis credentials and verify 429/fail-closed behavior.
- Configure Supabase PITR, age private-key storage, off-site object storage, scheduled backups, monitoring and restore drills.
- QR token is a bearer secret, not physical-presence proof; copied QR codes can be used remotely until rotated.
- Guest orders remain unpaid; no public payment initiation or guest order tracking is implemented.
- Run full dependency install, typecheck, lint, production build, DB integration tests, payment sandbox tests and load/soak tests.
