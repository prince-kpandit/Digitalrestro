# Phase 26 — Restaurant Management & Settings

## Implemented
- Owner-only restaurant profile settings: name, description, phone, address, logo/cover URLs, brand colours and timezone.
- Weekly opening-hours editor (Monday–Sunday) with open/close times and closed-day flags.
- Owner-controlled `is_accepting_orders` switch. A PostgreSQL `BEFORE INSERT` trigger rejects all new orders for a restaurant while disabled, including orders created through the service-role QR RPC. Existing orders are not changed.
- Owner-only table listing and creation, with server-side validation and a `SECURITY DEFINER` RPC that checks the active owner membership and writes an audit event.
- Table QR regeneration through the existing owner/manager-protected QR rotation endpoint. A regenerated QR invalidates the prior token.
- Profile and table mutations use narrow, role-checked database RPCs because direct writes to core tenant tables are revoked by the RBAC migration.
- All owner API responses are private and non-cacheable. Tenant IDs are derived from the authenticated membership, not the browser payload.
- Customer payment options remain Cash and Pay at Counter only. No online payment gateway or sandbox was added.

## Migration
Apply `supabase/migrations/0018_restaurant_management_settings.sql` to a staging database before trying the settings page.

## Repository validation
- Automated tests: 104/104 passed.
- Shell syntax: run separately as part of release checks.
- Migration sequence: 0001–0018 is contiguous.
- ZIP integrity: verified after packaging.

## Not verified
No live Supabase migration, PostgreSQL integration test, browser test, production build, or deployment was performed. This archive does not include `package-lock.json` or installed dependencies, so TypeScript/ESLint/Next build checks remain blocked until a reviewed lockfile and dependencies are provided. The trigger and RPCs must be exercised against staging with owner, manager, staff, kitchen, inactive membership, cross-tenant and ordering-disabled cases before production.

## Operational notes
- Opening hours are stored as a weekly schedule in the restaurant's configured timezone. This phase stores and edits the schedule; it does not automatically close ordering at scheduled times. The explicit `is_accepting_orders` switch is enforced.
- Logo and cover fields accept URLs; this phase does not implement file upload/storage management.
- Table management in this phase supports listing and creating tables plus QR regeneration; editing/deleting tables is not included.
