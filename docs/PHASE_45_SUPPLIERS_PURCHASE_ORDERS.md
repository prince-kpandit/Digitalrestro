# Phase 45 — Suppliers, Purchase Orders & Stock Receiving

## Delivered
- Tenant-scoped supplier records with manager/owner-only reads and RPC-gated creation.
- Purchase orders with a unique generated order number, supplier, ingredient lines, ordered quantity and unit cost in paisa.
- Owner/manager APIs and inventory-screen controls to add suppliers, create purchase orders and receive outstanding quantities.
- Atomic receipt workflow locks the order, order lines and stock rows; rejects over-receipt; updates inventory quantity and unit cost; records an inbound inventory movement and audit event.
- Partial receipts retain `partially_received`; complete receipts become `received`.
- RLS is enabled on all three new tables. Direct writes are revoked from authenticated clients; writes occur through membership-checking security-definer RPCs.

## Operational limits
- Purchase order creation currently supports 1–100 lines per order.
- Receipt UI receives all remaining quantity for the first outstanding line per click; the RPC supports a bounded array of multiple receipt lines.
- No supplier payments, accounts payable, email supplier notifications, automatic purchase generation, or external procurement integration is included.
- Supplier and purchase-order records are not deleted by the UI; this preserves audit history.
- Migration `0037_suppliers_purchase_orders.sql` must be reviewed and applied through the normal staging migration process before use.

## Validation boundaries
Automated repository tests and shell syntax checks do not prove PostgreSQL migration execution, RLS behavior against a live database, or production deployment. Those require a configured staging environment and explicit release approval.
