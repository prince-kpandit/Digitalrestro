# Business Intelligence & AI-Assisted Insights

## Included

- Tenant-scoped paid sales, paid order count and average order value for 7, 30 or 90 days.
- Daily paid sales trend.
- Top ten menu items by units sold and recorded sales value.
- Low-stock list based on `quantity_on_hand <= reorder_level`.
- Recorded expense totals and category breakdown.
- A transparent seven-day directional estimate based on the selected period's trailing average daily paid revenue and item unit sales.

## Setup

1. Apply migrations in order through `0007_business_intelligence.sql` using the Supabase migration workflow.
2. Sign in as a restaurant owner or manager.
3. Open `/manager/analytics`.
4. Confirm that the authenticated user's active membership is unique; the current application membership helper intentionally requires a single active restaurant context.

## Security

The API obtains restaurant context from the authenticated membership; it does not accept a restaurant ID from the browser. The database function independently checks `auth.uid()`, the explicit restaurant ID, and owner/manager role. Function execution is revoked from `public` and `anon` and granted to `authenticated`. Results are `private, no-store` and are not cached publicly.

## Metric definitions and limitations

- Revenue includes only orders with `payment_state = 'paid'` and excludes cancelled orders.
- Monetary columns are stored in minor units (NPR paisa); the interface displays NPR by dividing by 100.
- Expenses are recorded expenses only. `Revenue less recorded expenses` is **not net profit**: recipe-level cost of goods sold, payroll not entered as an expense, taxes, payment fees, wastage and other missing costs are not inferred.
- The demand outlook is a simple trailing-period average, not machine learning. It does not account for weekdays, seasonality, holidays, promotions, stock constraints or menu availability.
- Inventory demand forecasting at ingredient level requires menu recipes/BOM mappings and automatic ingredient consumption on fulfilled orders; this release does not fabricate those relationships.
- Daily trend dates currently use the database session's date boundary (UTC in typical Supabase deployments), not each restaurant's configured timezone.
- Ensure historical orders, payments, inventory and expenses are accurate before using the dashboard for business decisions.

## Production validation still required

Apply the migration to a staging Supabase project, verify owner/manager access and staff denial, test each period against hand-calculated fixture data, confirm currency units, then run the application's full dependency install, typecheck, lint and production build. No live database or payment provider has been tested as part of this source change.
