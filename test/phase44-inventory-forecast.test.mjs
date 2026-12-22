import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/0036_inventory_forecasting.sql', 'utf8');
const route = readFileSync('src/app/api/inventory/forecast/route.ts', 'utf8');
const ui = readFileSync('src/app/inventory/ui.tsx', 'utf8');

test('forecast RPC is tenant-scoped and restricted to owner/manager', () => {
  assert.match(migration, /get_inventory_forecast/);
  assert.match(migration, /rm\.restaurant_id=p_restaurant_id/);
  assert.match(migration, /v_role not in \('owner','manager'\)/);
  assert.match(migration, /grant execute .* to authenticated/);
});
test('forecast uses stock-out movements and bounded lookback/cover windows', () => {
  assert.match(migration, /m\.direction='out'/);
  assert.match(migration, /p_lookback_days not between 7 and 90/);
  assert.match(migration, /p_target_cover_days not between 1 and 60/);
  assert.match(migration, /suggested_reorder_quantity/);
});
test('forecast API validates ranges and disables shared caching', () => {
  assert.match(route, /membership\.restaurant_id/);
  assert.match(route, /Cache-Control.*private, no-store/);
  assert.match(route, /lookbackDays < 7/);
});
test('inventory UI displays forecast and labels it advisory', () => {
  assert.match(ui, /Stock forecast/);
  assert.match(ui, /Advisory only/);
  assert.match(ui, /estimated_days_remaining/);
});
test('migration sequence ends at 0041 without gaps', () => {
  const files = readdirSync('supabase/migrations').filter(x => /^\d{4}_.*\.sql$/.test(x)).sort();
  assert.equal(files.length, 41);
  assert.deepEqual(files.map(f => Number(f.slice(0, 4))), Array.from({ length: 41 }, (_, i) => i + 1));
});
