# Phase 34 – Customer Experience & Loyalty Audit

## Implemented in repository
- Customer email magic-link sign-in and callback session exchange.
- Customer profile read/update APIs protected by Supabase Auth and row-level security.
- Customer order history for orders explicitly linked to the authenticated customer.
- QR/order-ID claim RPC: requires an authenticated user, matching restaurant slug + table QR token, and an unclaimed matching order.
- Customer favorites scoped to the authenticated user and tenant/menu-item foreign keys.
- Restaurant reward catalog and customer points ledger.
- Points accrue at 1 point per NPR 100 only when a linked order is both served/closed and paid. The unique order/entry constraint prevents duplicate earning.
- Reward redemption runs in a database function with a row lock and balance check.
- Payment policy unchanged: cash and pay-at-counter only; no online gateway or sandbox work.

## Validation performed
- `node --test`: 154/154 repository tests pass.
- `bash -n` for all scripts: pass.
- Active migrations 0001–0025: contiguous.
- Release validation is blocked because `package-lock.json` and `node_modules` are absent; lint, typecheck and Next.js production build were skipped.
- ZIP integrity checked after packaging.

## Important limitations / deployment gates
- Migration `0025_customer_loyalty.sql` has not been applied to staging or production.
- No live Supabase Auth, email delivery, RLS, SQL trigger, reward-redemption concurrency, or real database test was run.
- Customer must sign in with an email magic link and claim an order using the order ID plus the restaurant/table QR details before it appears in account history and earns points.
- Loyalty earning is intentionally conservative: only paid and served/closed orders accrue points. The rate is currently fixed at 1 point per NPR 100 and is not configurable in the UI.
- Owner/manager reward-catalog administration UI and customer favorite buttons on the QR menu are not included in this phase; the protected APIs/schema are present.
- Customer authentication availability depends on Supabase Auth email provider and redirect URL configuration in the deployment environment.

## Production status
Not production-approved. Apply and test migration in staging, configure Auth email/redirect settings, run RLS and concurrency acceptance tests, install dependencies from a reviewed lockfile, and pass lint/typecheck/build before deployment.
