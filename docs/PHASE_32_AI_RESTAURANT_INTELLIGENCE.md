# Phase 32 — AI-assisted Restaurant Intelligence

## Delivered

- Added `get_ai_restaurant_insights(uuid, integer)` in migration `0024_ai_restaurant_intelligence.sql`.
- Added `GET /api/manager/ai-insights` and an AI-assisted insights panel to `/manager/analytics`.
- Added paid-revenue trend comparison (recent 7 days versus the preceding 7 days).
- Added product demand estimates from the last 14 days of paid item sales.
- Added top paid-order hours using the restaurant's configured timezone.
- Added ingredient restock review suggestions from current reorder levels and recorded recipe consumption, including configured variant/add-on recipes.
- Added rule-based business recommendations and explicit methodology/limitations.
- Kept the existing cash/counter-only payment policy. This feature does not initiate, verify, or simulate digital payments.

## Security

- The database function requires an authenticated active owner or manager membership for the requested restaurant.
- Function execution is revoked from `PUBLIC` and `anon`; authenticated execution is granted and tenant membership is checked inside the function.
- The API derives restaurant identity from `requireMembership`, checks owner/manager role, and sends private no-store responses.
- No external AI provider or secret API key is required.

## Method and limitations

These are explainable SQL heuristics, not a trained machine-learning model or third-party LLM. Forecasts are directional estimates based on recorded paid orders. Ingredient recommendations depend on accurate inventory counts and configured base/variant/add-on recipes. They are not purchase orders, guaranteed forecasts, net-profit calculations, or supplier-specific quantities. Peak hours use the restaurant timezone configured in its profile. Unpaid and cancelled orders are excluded from sales trends.

## Validation in this repository

- Automated repository tests: 143 passed.
- Shell script syntax checks: passed.
- Migration filenames: 24 contiguous migrations (`0001`–`0024`).
- ZIP integrity: verified after packaging.
- Not performed: PostgreSQL execution of migration/RPC, live Supabase/RLS tests, TypeScript, ESLint, Next.js production build, or deployment. The supplied archive has no `package-lock.json` or `node_modules`, and no staging credentials are available in this environment.

## Staging acceptance checklist

1. Apply migration `0024_ai_restaurant_intelligence.sql` to a disposable staging database after migrations `0001`–`0023`.
2. Verify an active owner and manager can retrieve insights for their own restaurant.
3. Verify kitchen/staff, inactive memberships, anonymous users, and cross-tenant restaurant IDs are denied.
4. Verify paid/cancelled/unpaid order fixtures produce the expected sales trend and product demand.
5. Verify peak hours respect the restaurant timezone.
6. Verify base, variant, and add-on recipe usage contributes to ingredient suggestions.
7. Verify an empty-history restaurant returns empty arrays and zero-valued trend fields without errors.
8. Run lint, typecheck, and production build with a reviewed lockfile before any release.
