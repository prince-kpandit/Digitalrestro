# Public QR Ordering (v1.0 phase 2)

## Flow

1. Migration `0004_public_qr_ordering.sql` creates a cryptographically random 192-bit token for every table.
2. An owner/manager calls `POST /api/tables/qr-token` with `{ "tableId": "<uuid>" }` while signed in. The endpoint rotates the token and returns a URL such as `https://your-domain/r/restaurant-slug?token=<secret>`.
3. Print that URL as the table's QR code. The token is a bearer secret: anyone who has a copy can place orders for that table. Keep printed QR codes physically controlled and rotate a token immediately if copied or exposed.
4. Guests scan the QR, load the menu through `GET /api/public/menu`, add items to the cart and place an order through `POST /api/public/orders`.
5. The database function calculates prices from the live menu, checks availability and creates the order, session, line items and audit event in one transaction.

## Security properties

- No anonymous SELECT/INSERT policies are added to tenant tables.
- Public functions expose only customer menu fields and accept only a table QR token.
- QR tokens are 24 random bytes encoded as 48 lowercase hexadecimal characters. The storefront sends `no-referrer` and `no-store` headers because the token is carried in the URL.
- The token is not selectable through normal authenticated `restaurant_tables` reads. The owner/manager rotation RPC returns it once.
- Order totals and item names/prices are server/database-derived; client-submitted prices are ignored.
- Orders are idempotent per restaurant using a client-generated idempotency key.
- Request body size, item count, quantity, note length and duplicate item IDs are validated.
- Public menu and order APIs use a shared Upstash Redis REST rate limiter. In production the endpoints fail closed if Redis is missing or unavailable.

## Required production environment

Set `APP_BASE_URL` to the exact HTTPS origin, and configure:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

The existing Supabase server-only service role key is also required by the public API routes. Never expose it as a `NEXT_PUBLIC_*` variable. Restrict it to server runtime secrets.

## Apply and verify

1. Apply migrations `0001` through `0004` in order to a disposable Supabase project first.
2. Verify the owner/manager can rotate a QR token and a staff/kitchen role cannot.
3. Verify a valid QR token returns only the matching restaurant's active categories and available items.
4. Verify a bad token, another restaurant's slug, unavailable item, duplicate item, invalid quantity and oversized request are rejected.
5. Submit the same idempotency key twice and confirm the same order ID is returned without duplicate order lines.
6. Confirm anonymous users cannot directly query `restaurant_tables`, `menu_items`, `orders`, `order_items` or `payments` through PostgREST.
7. Confirm the public order endpoint returns 429 after five attempts per ten-minute IP window, and menu endpoint after 60 requests per minute.
8. Rotate a token and confirm the old printed QR stops working.

## Known limitations / launch blockers

- QR tokens are bearer credentials, not proof of physical presence. A copied QR can be used remotely. This build intentionally supports table QR convenience; add a staff-confirmation/PIN challenge if remote abuse is unacceptable.
- Guest ordering does not collect payment online yet. Payment state remains `unpaid`; the guest UI directs the customer to restaurant payment instructions.
- Tax, service charge, discounts, modifiers/add-ons, stock reservation, and order cancellation are not part of this guest flow. Do not imply those are supported until implemented and tested.
- Upstash rate limiting is IP-based. Add CDN/WAF bot controls and abuse monitoring for a public launch.
- The SQL migration has not been run against the user's live Supabase project. Test in staging before production.

## Guest order tracking (migration 0005)

After applying `0005_guest_order_tracking.sql`, the order confirmation screen polls the public-safe tracking endpoint every five seconds. The lookup requires both the table QR bearer token and the UUID of the order, and returns only order state, payment state, total, creation time, and item names/quantities. It does not expose customer identity, staff data, payment references, or internal notes.

The customer can optionally enable browser notifications after the order is placed. Notifications are local browser notifications while the page remains open; this is not push messaging and does not guarantee delivery after the page is closed. The kitchen board continues polling its authenticated endpoint for staff-side order updates.

Apply migrations in order: `0001_initial.sql` through `0005_guest_order_tracking.sql`. Public tracking uses the same Upstash-backed rate limiter as other public routes. Configure Redis before production; public endpoints fail closed when Redis is unavailable in production.
