import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url).pathname, 'utf8');
const migration = read('../supabase/migrations/0018_restaurant_management_settings.sql');
const settingsApi = read('../src/app/api/owner/settings/route.ts');
const tablesApi = read('../src/app/api/owner/tables/route.ts');
const ui = read('../src/app/owner/settings/ui.tsx');
const orderApi = read('../src/app/api/public/orders/route.ts');

test('Phase 26 migration adds tenant restaurant profile and opening hours', () => {
  for (const field of ['description','phone','address','opening_hours','is_accepting_orders']) assert.match(migration, new RegExp(`add column if not exists ${field}`));
});
test('Ordering availability is enforced in PostgreSQL before every new order', () => {
  assert.match(migration, /create trigger orders_require_restaurant_open before insert on public\.orders/i);
  assert.match(migration, /r\.is_accepting_orders = true/i);
  assert.match(orderApi, /not accepting new orders/i);
});
test('Restaurant settings API is owner-only and tenant-scoped', () => {
  assert.match(settingsApi, /membership\.role !== 'owner'/);
  assert.match(settingsApi, /p_restaurant_id: membership\.restaurant_id/);
  assert.match(migration, /update_owner_restaurant_settings/);
  assert.match(settingsApi, /validHours/);
  assert.match(settingsApi, /primary_color/);
});
test('Table management is owner-only and validates input', () => {
  assert.match(tablesApi, /membership\.role !== 'owner'/);
  assert.match(tablesApi, /p_restaurant_id: membership\.restaurant_id/);
  assert.match(migration, /create_owner_restaurant_table/);
  assert.match(tablesApi, /capacity as number\) > 30/);
});
test('Owner UI includes profile, hours, availability, tables and QR rotation', () => {
  for (const feature of ['Restaurant profile','Weekly opening hours','Accept new QR orders','Tables & QR codes','Regenerate QR']) assert.ok(ui.includes(feature));
  assert.match(ui, /\/api\/tables\/qr-token/);
});
test('Phase 26 migration remains present after later migrations', () => {
  const files = readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter(x => /^\d{4}_.*\.sql$/.test(x)).sort();
  assert.ok(files.some(f => f.startsWith('0019_')));
  assert.ok(files.includes('0019_menu_management.sql'));
});
