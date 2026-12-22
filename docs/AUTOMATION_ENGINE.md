# Automation Engine (migration 0008)

## Included

- Recipe-to-inventory mappings, scoped to a restaurant and editable only by owners/managers through `set_recipe_ingredient`.
- Automatic inventory consumption when an order first transitions into `accepted`.
- Atomic stock checks: if a mapped ingredient is insufficient, the order transition rolls back instead of accepting an order that cannot be fulfilled.
- Idempotent consumption ledger (`order_inventory_deductions`) and matching inventory movement records.
- Automatic low-stock alert opening, updating and resolving as inventory quantities/reorder levels change.
- Manager-only API routes to list recipe mappings and open low-stock alerts.

## Recipe setup

1. Create inventory items with consistent units (`kg`, `g`, `l`, `ml`, `pcs`, `pack`).
2. Map each menu item to each required inventory item using `POST /api/manager/automation/recipes` with `menu_item_id`, `inventory_item_id`, and `quantity_per_menu_item`.
3. Recipe quantities must use the inventory item's unit. Example: if flour is tracked in `kg`, enter `0.120` for 120 g only if your inventory unit is also `kg` and the quantity is expressed as 0.120 kg.
4. Review open alerts at `GET /api/manager/automation/alerts`.

## Operational behavior and limitations

- Stock is consumed at **order acceptance**, not payment or serving. This is the selected operational event for this release.
- Menu items without recipe mappings do not consume inventory. Configure complete recipes before enabling the workflow in a live restaurant.
- No automatic unit conversion is performed. Mixing `g` and `kg` will produce incorrect stock accounting; use one canonical unit per ingredient.
- If any configured ingredient has insufficient stock, the entire acceptance transaction fails. Managers must restock or correct the recipe before retrying.
- Low-stock alerts are persisted in the database. Email, SMS and WhatsApp delivery are not included; delivery needs a configured provider, consent rules and retry/dead-letter handling.
- This migration does not add staff scheduling or claim machine-learning forecasting.

## Apply and validate

Apply migrations `0001` through `0008` in order in a staging Supabase project first. Test: (1) correct quantity deduction; (2) repeated transition request does not deduct twice; (3) insufficient stock rolls back the order state; (4) one tenant cannot read another tenant's recipes, deductions or alerts; (5) alert opens at/below reorder level and resolves after restock. Take and verify a database backup before production migration.
