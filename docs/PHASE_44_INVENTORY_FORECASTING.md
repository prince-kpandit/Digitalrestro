# Phase 44 — Inventory Intelligence & Stock Forecasting

## Delivered
- Tenant-scoped owner/manager forecast API and database RPC.
- 30-day default lookback (configurable from 7–90 days) using recorded stock-out movements.
- Average daily usage, estimated days remaining, and suggested reorder quantity to reach a configurable target cover (1–60 days; UI defaults to 14).
- Forecast status labels: low stock, reorder soon, healthy, and no usage data.
- Supporting tenant/item/direction/time index and private no-store API responses.
- Inventory dashboard forecast table.

## Calculation and limitations
- Forecasts are advisory estimates, not guarantees. They assume recent recorded stock-out movements are representative of future demand.
- The forecast counts all recorded `out` movements, including recipe consumption, wastage, and manual stock-outs. It does not infer unrecorded usage.
- Items without stock-out history show no usage data and no estimated days remaining.
- Suggested reorder quantity is the non-negative amount needed to cover the target number of days at the observed average daily usage, less current stock.
- No purchase order is created, no supplier is contacted, and no inventory quantity is changed by this feature.
- Forecasts must be reviewed by restaurant staff before ordering.

## Security
- RPC verifies the caller has an active owner or manager membership for the requested restaurant.
- RPC is `SECURITY DEFINER` with a fixed search path and explicit tenant predicates.
- Public and anonymous execution is revoked; authenticated execution is role-gated in the function.
- API responses are marked private and no-store.

## Validation boundary
- Automated repository tests cover route wiring, access guards, forecast inputs, UI wiring, and migration numbering.
- This phase has not been tested against a live PostgreSQL/Supabase database. Apply migration `0036_inventory_forecasting.sql` to a staging database and verify execution plans, role grants, and forecast values before production use.
- Production build remains unverified where package dependencies/lockfile are unavailable.
