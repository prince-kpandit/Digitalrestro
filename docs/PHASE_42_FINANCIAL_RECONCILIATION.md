# Phase 42 — Financial Reconciliation & Business Analytics

## Delivered
- Owner/manager-only, tenant-scoped financial reconciliation RPC and API.
- Paid revenue is counted only for staff-confirmed `payment_state = 'paid'` orders that are not cancelled.
- Cash and physical-counter collections are separated, with order counts.
- Unpaid non-cancelled orders are shown as outstanding, not revenue.
- Cancelled order value and count are reported separately.
- Invoice count is included for invoices issued during the selected period.
- Daily collection breakdown is available for 7, 30, and 90-day periods.
- UI is embedded in Manager → Analytics and avoids caching financial responses.

## Payment policy
Customer payment preferences remain cash or pay at counter only. eSewa/Khalti/other digital payments, if used, are completed physically at the restaurant counter. A preference never marks an order paid; only the existing authorized staff payment confirmation does. No SMS, WhatsApp, phone OTP, or Twilio features are introduced.

## Migration
Apply `supabase/migrations/0034_financial_reconciliation_analytics.sql` to the intended database through the project's reviewed migration process. It has not been applied to any live database as part of this phase.

## Validation limits
The repository test suite and shell syntax checks are local checks only. No live PostgreSQL/Supabase execution, production build, deployment, or production acceptance test is claimed. Financial totals should be reconciled against the restaurant's source-of-truth cash register and accounting records before operational use.
