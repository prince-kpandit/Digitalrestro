# Phase 41 — Billing invoices and receipts

## Implemented
- Staff can issue an invoice only after the existing cash/counter payment confirmation has marked an order paid.
- Invoice creation is tenant-scoped, staff-role checked, idempotent per order, serialized for daily numbering, and stored as an immutable JSON snapshot.
- Invoice snapshots preserve item names, quantities, unit prices, line totals, subtotal, discount, stored tax amount, final total, currency, payment method, restaurant identity and optional PAN/VAT number.
- Staff order board offers invoice creation for paid orders and links to the invoice view.
- Invoice view is print-friendly; browser Print can be used to print or choose “Save as PDF”. No server-side PDF library was added.
- Owner can save an optional PAN/VAT identifier. It is displayed on the invoice but does not itself calculate or add tax.
- Invoice reads are restricted to active owner/manager/staff membership in the same restaurant. Direct writes are revoked; issuance occurs through a role-checked database function and audit log.

## Deliberate limits
- Customer payment choices remain **Cash** and **Pay at Counter** only. Digital payments, gateways and sandbox flows remain disabled.
- Customer selection does not settle an order. Only staff-confirmed payment can produce an invoice.
- Tax remains the tax amount already stored on the order. Existing QR order creation currently records zero tax; this phase does not invent VAT or change order totals. Configurable VAT/PAN tax calculation needs a separate reviewed checkout/pricing migration before being enabled.
- The PAN/VAT field is optional and is not a certification of tax registration or compliance.
- This phase provides printable invoices/receipts, not a server-generated PDF file or a complete daily billing-report dashboard.

## Migration
Apply `supabase/migrations/0033_billing_invoices.sql` in the target environment after reviewing it. It has not been applied to a live database as part of this repository work.

## Validation boundary
Repository tests and static checks do not prove SQL execution, RLS behavior against a live Supabase project, browser print fidelity, or production build success. Run staging migration, tenant-role tests, paid/unpaid invoice workflow, duplicate issuance and browser print checks before production.
