# Phase 25 — Owner Control Center

## Delivered in this repository
- Owner-only `/owner` page with an authenticated single-active-owner membership check.
- `/api/owner/overview` obtains restaurant context from the authenticated membership, never from a browser-supplied tenant ID.
- Migration `0017_owner_dashboard_overview.sql` adds a tenant-scoped `SECURITY DEFINER` RPC that independently verifies the authenticated user is an active owner of the requested restaurant.
- Operational snapshot: today's orders, open orders, paid revenue, paid/unpaid order counts, order-state pipeline, cash/counter customer preferences, and active non-owner memberships.
- Dashboard refreshes every 30 seconds and links to staff orders, business analytics and offers.
- Cash and Pay at Counter remain the only payment preferences. Preference counts are explicitly not treated as proof of settlement; digital payment is completed at the physical counter.

## Important interpretation
- Revenue includes only paid, non-cancelled orders created since the database's current-day boundary.
- Active staff counts active non-owner memberships; it is not a productivity or performance score.
- Payment preference counts are not settlement counts.
- Existing `/manager/analytics` remains the source for 7/30/90-day sales, expenses, top products and directional forecasts.

## Validation boundary
Repository tests can verify the presence of access-control and query invariants, but do not prove live PostgreSQL behavior. Apply migration 0017 to a staging database and test owner, manager, staff, kitchen, inactive-member and cross-tenant cases before production. TypeScript, lint and Next.js production build require the project lockfile and installed dependencies, which are not included in this ZIP.
