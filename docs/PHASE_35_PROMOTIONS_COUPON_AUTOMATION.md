# Phase 35 — Promotions & Coupon Automation

## Implemented in the repository

- Owner/Manager offer management now creates percentage or fixed-NPR coupons with an optional minimum order, maximum discount cap, expiry, and usage limit.
- Managers can activate/deactivate coupons; all mutations are scoped to the active membership's restaurant.
- The QR order API accepts an optional coupon code. The database function recalculates the subtotal from authoritative menu/variant/add-on prices, locks the coupon row, checks its dates/minimum/usage cap, computes the discount, reserves one usage, and records the redemption in the same transaction as order creation.
- `orders.discount_minor` stores the server-calculated discount and `orders.total_minor` stores the discounted total. Payment remains unpaid at order creation.
- Redemption rows are unique per order, tenant-scoped, RLS-enabled, and readable by owner/manager only.
- Public QR offers can show coupon discount terms. Legacy display-only codes with no configured discount remain visible but cannot be redeemed until configured as a real coupon.
- Cash and Pay at Counter remain the only customer payment preferences. No online gateway or sandbox was used.

## Validation performed

- `npm test`: 158/158 passed.
- `bash -n` across repository shell scripts: passed.
- Active migrations: 26 contiguous files (0001–0026).
- ZIP integrity: verified after packaging.

## Not verified / deployment blockers

- Migration `0026_promotions_coupon_automation.sql` has not been applied to a live or staging PostgreSQL database.
- PostgreSQL execution, concurrent coupon-cap race tests, Supabase RLS behavior, and real QR order checkout have not been exercised against a connected environment.
- TypeScript, ESLint, and Next.js production build were not run because this project archive does not include `package-lock.json` or installed dependencies.
- No production deployment was attempted.

Apply migration 0026 to a disposable staging database first, then test valid/expired/over-limit/minimum-order coupons and concurrent last-use attempts before release.
