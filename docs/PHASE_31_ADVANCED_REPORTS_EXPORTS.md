# Phase 31 — Advanced Reports & CSV Exports

## Delivered
- Added tenant-scoped `get_restaurant_report` RPC for daily paid sales, paid product sales, recorded ingredient deductions, inventory wastage, and recorded expenses.
- Added an owner/manager-only CSV export route. Restaurant scope comes from the authenticated active membership, never from a client-supplied restaurant ID.
- Added CSV download controls to Business Intelligence for 7-, 30-, and 90-day periods.
- CSV cells are quoted and embedded quotes escaped; responses are private/no-store and sent as attachments.
- Report values are historical recorded data. Sales use paid, non-cancelled orders; inventory usage reflects recorded deduction rows; wastage cost is an estimate using current ingredient unit cost.

## Accounting limitations
- `revenue_paisa` / `sales_paisa` are stored order totals in minor currency units. The app currently formats NPR by dividing minor units by 100.
- These reports do not calculate net profit. They do not subtract cost of goods sold, taxes, payment fees, payroll accruals, or expenses not entered in the app.
- Wastage estimated cost uses the current inventory unit cost, not a historical weighted-average cost.
- Inventory usage report covers deductions recorded by the stock automation; missing/unconfigured recipes are not inferred.

## Validation boundary
- Automated tests and static checks can validate repository contracts only.
- Migration `0023_advanced_reports_exports.sql` has not been applied to a live/staging database in this environment.
- No real database query, browser download, or production deployment is claimed.
