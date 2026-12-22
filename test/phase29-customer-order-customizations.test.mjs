import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const migration = readFileSync('supabase/migrations/0021_customer_order_customizations.sql', 'utf8');
const api = readFileSync('src/app/api/public/orders/route.ts', 'utf8');
const menu = readFileSync('src/app/r/[slug]/MenuClient.tsx', 'utf8');
const kitchenApi = readFileSync('src/app/api/kitchen/orders/route.ts', 'utf8');
const kitchenUi = readFileSync('src/app/kitchen/ui.tsx', 'utf8');
test('Phase 29 migration is contiguous and adds immutable order option snapshots', () => {
  const files = readdirSync('supabase/migrations').filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  assert.equal(files.length, 41);
  assert.ok(files.includes('0029_customer_phone_verification_realtime.sql'));
  assert.match(migration, /add column if not exists option_snapshot jsonb not null default '\[\]'::jsonb/i);
});
test('server validates option IDs, add-on count, duplicate add-ons and per-line notes', () => {
  assert.match(api, /variantId/);
  assert.match(api, /addonIds/);
  assert.match(api, /new Set\(addonIds\)/);
  assert.match(api, /lineNote.length > 250/);
});
test('database validates selected variants and add-ons against the same tenant and item', () => {
  assert.match(migration, /Selected variant is unavailable/);
  assert.match(migration, /Selected add-on is unavailable/);
  assert.match(migration, /Please choose a variant/);
  assert.match(migration, /a\.menu_item_id=\(v_row\.e->>'menu_item_id'\)::uuid/);
});
test('authoritative server prices determine order totals; client prices are not accepted', () => {
  assert.match(migration, /v_unit_price := v_unit_price \+ v_variant\.price_delta_minor/);
  assert.match(migration, /v_addon_total/);
  assert.match(migration, /v_subtotal := v_subtotal \+/);
  assert.match(migration, /unit_price_minor,notes,option_snapshot/);
});
test('QR customer UI supports variant selection, add-ons and calculated line totals', () => {
  assert.match(menu, /Size \/ variant/);
  assert.match(menu, /Extras/);
  assert.match(menu, /lineUnitPrice/);
  assert.match(menu, /variantId, addonIds, notes/);
  assert.match(menu, /value="cash"/);
  assert.match(menu, /value="counter"/);
});
test('kitchen order ticket displays the saved customization snapshot', () => {
  assert.match(kitchenApi, /option_snapshot/);
  assert.match(kitchenUi, /option_snapshot\?\.length/);
});
test('order creation remains unpaid and restricted to cash/counter', () => {
  assert.match(migration, /p_payment_method is null or p_payment_method not in \('cash', 'counter'\)/);
  assert.match(migration, /'placed','unpaid',p_payment_method/);
});
