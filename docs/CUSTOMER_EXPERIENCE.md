# Customer Experience Add-on

This release adds public restaurant offers, verified post-service feedback, printable receipts, and a browser-local recent-order list.

## Database
Apply `supabase/migrations/0006_customer_experience.sql` after migrations `0001` through `0005`.

## Offers
Owners/managers can create offers with `POST /api/manager/offers` and list them with `GET /api/manager/offers`. Public offer display is available at `GET /api/public/offers?slug=...&token=...`.

Offers are informational in this release. A displayed offer code is not a checkout discount and does not change order totals. Coupon validation, discount calculation, redemption limits, and atomic redemption remain a separate pricing milestone.

## Feedback
A customer can submit one 1–5 star review after the order reaches `served`. The database function verifies the restaurant slug, table QR token, order/table relationship, and order state. A unique order constraint prevents duplicate reviews. Manager review moderation/dashboard is not included yet.

## Receipt and order history
The order screen includes a browser print/save action. Recent order IDs and totals are stored in local storage, scoped to the restaurant slug and table QR token, with a maximum of ten entries. This is device/browser-local convenience, not cross-device customer account history. Clearing browser storage removes it.

## Privacy and production notes
No customer phone number, email address, or other contact data is collected. Public endpoints are rate-limited and use no-store responses. Configure Upstash Redis in production; the existing rate limiter intentionally fails closed if Redis is unavailable. Test the migration and all RPCs in staging before production.
