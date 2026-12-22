# Phase 21 — Cash & Counter Payment Release Audit

## Scope

The customer QR ordering flow offers exactly two payment preferences:

- `cash`: customer intends to pay cash to restaurant staff.
- `counter`: customer will complete eSewa, Khalti, Fonepay, or another accepted digital method directly with staff at the physical counter.

No online payment collection is enabled. Khalti/eSewa initiation and callback routes return HTTP 410. The preference is not evidence of payment and must never set an order to paid.

## Repository evidence

- `src/app/r/[slug]/MenuClient.tsx` renders only Cash and Pay at counter.
- `src/app/api/public/orders/route.ts` validates the preference against `cash | counter` and persists it after creating the order.
- `supabase/migrations/0013_cash_and_counter_payments.sql` adds a database check constraint and explicitly documents that the field is not proof of payment.
- The four legacy online payment initiation/verification endpoints return HTTP 410.

## Validation performed

- Node test suite: 79 tests pass (see current release validation output).
- All shell scripts pass `bash -n`.
- Active migrations are contiguous from 0001 through 0013.
- ZIP archive integrity verified.

## Important operational caveat

The order creation RPC and subsequent payment-preference update are separate database operations. If the order RPC succeeds but the preference update fails, the API returns 503 while the order may already exist. Keep the same idempotency key on client retry and have staff check the order queue. A future database migration should make order creation and preference persistence one atomic RPC operation before high-volume production use.

## Still not verified

No live Supabase migration, live staging workflow, role-based staff payment confirmation, production build, load test, or backup restore was run. The repository currently has no `package-lock.json` or installed `node_modules`, so lint, TypeScript, and Next.js production build are blocked. Do not treat this audit as production approval.

## Manual acceptance checklist

1. Customer submits a QR order with Cash; staff sees Cash as the preference.
2. Customer submits a QR order with Pay at counter; staff sees Counter as the preference.
3. Both orders remain unpaid until an authorized staff member records actual receipt.
4. Customer cannot call a public endpoint to mark an order paid.
5. Khalti/eSewa online initiation and callback routes return 410.
6. A second restaurant cannot view or mutate the first restaurant's orders.
