# Phase 27 — Menu Management System

## Implemented
- Added `/owner/menu` for owner/manager menu administration and linked it from the owner dashboard.
- Category create/edit, ordering and active/hidden control.
- Food item create/edit, category assignment, description, NPR price, HTTPS image URL, ordering and available/out-of-stock control.
- Added `0019_menu_management.sql` with tenant- and role-checked security-definer RPCs, input constraints, audit records and indexes.
- Public QR menu continues to include only active categories and available items; it now includes category descriptions and deterministic sort order.
- Menu changes are reflected on the next QR menu fetch. Existing orders retain their stored order-item snapshots.
- Cash and Pay at Counter remain the only customer payment choices. No online payment gateway or sandbox was added.

## Safe deletion behavior
Menu items are not hard-deleted because historical orders and recipes may reference them. Use Out of Stock to remove an item from ordering. Categories can be hidden; existing item/order history is retained. A dedicated archive workflow can be added later if needed.

## Image handling limitation
This phase accepts HTTPS image URLs only. It does not upload image files; a secure Supabase Storage bucket, object-size/MIME validation and storage policies must be configured before enabling uploads.

## Validation boundary
Static repository tests cover role checks, tenant scoping, RPC grants, validation, audit logging and public-menu filtering. They do not execute PostgreSQL or prove RLS/RPC behavior on a live Supabase project. Apply migration 0019 in disposable staging and test owner, manager, staff, kitchen, inactive member and cross-tenant access. TypeScript, ESLint and Next.js build require dependencies and a lockfile, which are absent from the supplied archive.
