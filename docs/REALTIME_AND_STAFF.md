# v0.7 Realtime and staff operations

- `/staff` provides a staff service desk for guest assistance requests.
- Staff can claim or complete requests using a tenant-scoped server RPC.
- Changes are audit logged.
- Supabase Postgres Changes subscription refreshes the staff board; 15-second polling is fallback.
- Customer request creation is not exposed until QR session / venue-presence verification is connected.
- Confirm the existing `tables(restaurant_id,id)` composite key and `audit_logs` column names before applying migration 0008.
- Realtime depends on project publication settings and RLS. Verify tenant isolation with two test restaurants.
- Kitchen v0.6 still uses API polling; enable instant kitchen updates by adding the same authenticated subscription pattern and refreshing `/api/kitchen/orders`.
