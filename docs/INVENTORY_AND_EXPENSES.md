# v0.9 Inventory & expenses

## Included
- Tenant-scoped ingredient records and stock balances
- Stock-in / stock-out ledger
- Low-stock warnings based on reorder level
- Estimated inventory valuation using unit cost in paisa
- Operating expense recording in integer paisa
- Owner/manager-only RPC writes and audit-friendly movement history

## Important limitations
- Automatic recipe-based stock deduction is not enabled yet. It requires recipe/ingredient mapping, unit conversion rules and a clearly defined consumption event (for example, order accepted or completed) to avoid deducting twice.
- Supplier directory, purchase orders, invoice uploads and supplier payment tracking are planned for a later release.
- This dashboard is an initial operational interface; no profit figure is claimed because ingredient consumption, taxes, discounts, refunds and complete revenue reconciliation are not yet unified.

## Apply and test
1. Apply migrations `0001` through `0010` in order.
2. Confirm `restaurant_members` has one active membership per user or adapt the membership selection for multi-restaurant users.
3. Confirm item prices and order line `unit_price` are integer paisa.
4. Test concurrent stock-out requests; row locking should prevent negative balances.
5. Verify two-tenant RLS isolation.
6. Run `npm install`, `npm run build`, database backup/restore and load tests.
