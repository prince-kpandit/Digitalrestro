# Phase 48 — Advanced Business Intelligence

Adds a tenant-scoped owner/manager dashboard panel for a seven-day weekday-based revenue/order outlook and aggregate repeat-customer behaviour.

## Forecast method

The database function `get_advanced_business_intelligence` uses recorded paid, non-cancelled orders from up to the previous 56 days. It groups revenue and order counts by local weekday and uses the weekday averages to estimate the next seven days. It reports historical sample counts so operators can judge data sufficiency. This is a transparent heuristic, not machine learning or a guaranteed forecast.

## Customer behaviour

Reports aggregate customer counts, repeat-customer share (two or more paid orders), and customers active in the selected 7/30/90-day period. No customer identifiers or email addresses are returned. Only paid orders are included.

## Security and deployment

- API requires an active owner/manager membership.
- Database function independently checks `auth.uid()` and tenant membership.
- Function execution is revoked from `public` and `anon`; authenticated execution is granted.
- Apply `supabase/migrations/0040_advanced_business_intelligence.sql` to a disposable/staging database first and verify query plans, timezone behavior, RLS, and sample data before normal deployment.
- This phase does not send marketing messages, change prices, create orders, or mutate inventory.
- No live database migration or production deployment is performed by this change.
