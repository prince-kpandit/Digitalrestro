# Phase 30 — Advanced Inventory Automation

## Implemented in this repository

- Added tenant-scoped `recipe_option_ingredients` mappings so selected variants and add-ons can consume their own ingredients.
- Replaced the order-acceptance inventory trigger with a combined base-recipe plus selected-option calculation. Stock rows are locked, insufficient stock aborts the same transaction, and the existing unique order deduction ledger keeps retries idempotent.
- Added an owner/manager-only RPC to configure option ingredient quantities with an audit event.
- Added an owner/manager-only wastage RPC and API route. Wastage is recorded in a dedicated table, creates an outbound inventory movement, and cannot reduce stock below zero.
- Existing low-stock alert and base-recipe menu availability triggers remain active and are invoked by stock updates.
- Payment remains cash or pay-at-counter only; this phase does not add or test online payment gateways.

## Migration

Apply `supabase/migrations/0022_advanced_inventory_automation.sql` after migrations `0001`–`0021` in a disposable/staging database first. Verify the schema and trigger behavior before any production rollout.

## Validation performed locally

- Node automated repository tests: see release audit output.
- Shell syntax checks: see release audit output.
- Migration filename sequence: 22 contiguous migrations (`0001`–`0022`).
- ZIP archive integrity: checked after packaging.

## Not verified

No live or staging PostgreSQL database was connected. SQL migration execution, transactional concurrency, Supabase RLS behavior, Next.js production build, TypeScript, and ESLint are not certified by static repository tests. Variant/add-on ingredient mappings must be configured by the restaurant before those options consume stock. This phase adds a wastage API endpoint; a dedicated wastage entry form in the inventory dashboard remains future UI work.
