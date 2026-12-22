# Phase 46 — Loyalty Membership Tiers

## Scope
Adds restaurant-configurable customer membership tiers to the existing points and rewards system. Tier status is derived from the customer's cumulative positive `earned` ledger entries for that restaurant. Redeeming points does not lower lifetime earned points or demote a customer.

## Database
Apply `supabase/migrations/0038_loyalty_membership_tiers.sql` after migrations 0001–0037. The new table is tenant-scoped, has RLS enabled, permits authenticated customer reads of active tiers, and restricts writes to active owner/manager memberships.

## APIs
- `GET /api/owner/loyalty-tiers`: lists tiers for the current restaurant (owner/manager).
- `POST /api/owner/loyalty-tiers`: creates a tier or updates one by `id`; accepts `name`, `description`, `minLifetimePoints`, `sortOrder`, and `isActive`.
- `GET /api/customer/rewards?restaurantId=<uuid>`: now also returns `lifetimeEarnedPoints`, `membershipTier`, and `nextTier` alongside rewards, recent transactions, and spendable points balance.

## Important behavior
- Thresholds are lifetime earned points, not current redeemable balance.
- Tier definitions are optional; no default tiers are inserted automatically.
- Tier benefits are descriptive only; no automatic discount, price change, or free item is applied.
- Existing earning rule (1 point per NPR 100 on paid and served orders) and redemption flow remain unchanged.
- Customer communications remain email-only. No SMS, WhatsApp, phone OTP, or Twilio functionality is added.
- Payment choices remain Cash and Pay at Counter only.

## Validation boundaries
Repository tests and static checks do not prove that the migration has been applied to a live Supabase database. Staging migration execution, RLS verification against PostgreSQL, dependency installation, lint/typecheck, and production build remain separate release gates.
