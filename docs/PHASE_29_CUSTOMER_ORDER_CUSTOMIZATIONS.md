# Phase 29 — Customer Order Customizations

## Delivered in the repository

- QR menu customer UI lets a customer select an available variant and multiple add-ons.
- Customer-visible line totals are calculated from menu metadata for convenience; the database independently recomputes every price from the tenant's current menu records.
- The public order API validates UUIDs, quantity, duplicate menu item/add-on IDs, add-on count, and per-line note length before invoking the order RPC.
- The order RPC validates each selected option against the same restaurant and menu item, requires a variant when that item has available variants, and persists option names/prices in `order_items.option_snapshot` for historical stability.
- Kitchen order retrieval and ticket display include the saved option snapshot and per-line notes.
- The existing payment contract remains Cash / Pay at Counter only. New orders remain unpaid until authorized staff confirm receipt. No payment gateway or sandbox was used.

## Migration

Apply `supabase/migrations/0021_customer_order_customizations.sql` after migrations `0001`–`0020` in a staging database, then verify the RPC and order-item snapshots before production consideration.

## Validation performed locally

- `npm test`: 130/130 pass.
- Shell script syntax checks: recorded in the release audit after running `bash -n` over all scripts.
- ZIP archive integrity: checked after packaging.

## Not verified

No live Supabase migration, PostgreSQL execution/concurrency test, storage test, staging test, TypeScript check, ESLint run, or Next.js production build was performed in this environment. The archive has no `package-lock.json` or installed `node_modules`, so dependency-backed checks remain blocked. This phase is not production approval.
