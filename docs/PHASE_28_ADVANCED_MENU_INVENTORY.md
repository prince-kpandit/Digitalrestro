# Phase 28 — Advanced Menu & Inventory Integration

## Included in this source package
- Supabase Storage `menu-images` public-read bucket, 5 MB limit, JPEG/PNG/WebP allowlist, and tenant-folder write policies restricted to active owner/manager memberships.
- Authenticated upload endpoint checks role, file size, declared MIME type, and file signatures before upload.
- Tenant-scoped menu variants and add-ons with audited owner/manager RPC writes.
- Recipe ingredient mapping reuses the existing inventory recipe RPC.
- Computed `menu_items.inventory_available` follows configured recipe ingredients. An item is hidden from the public QR menu when any configured ingredient is inactive or cannot make one portion.
- Existing low-stock alerts are surfaced in the owner menu manager.
- Existing order-level special instructions remain available.

## Important scope boundary
Variant/add-on definitions are stored and returned in public menu metadata, but customer selection, server-side price calculation, and immutable order-item snapshots for selected options are **not** wired into the order RPC yet. Do not advertise these options as orderable until that order contract is implemented and tested. The recipe stock check is a one-portion availability check; the existing order acceptance trigger still performs atomic quantity-based deductions and rejects insufficient stock.

## Validation boundary
Static regression tests and shell syntax checks can be run locally. No live Supabase Storage, PostgreSQL migration, RLS, image upload, or production deployment test is claimed. Apply migration `0020_advanced_menu_inventory.sql` to a disposable staging database first, verify storage policies and tenant isolation, then run upload and QR-menu acceptance tests before production.
