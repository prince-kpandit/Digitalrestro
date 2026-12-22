import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const page = read('src/app/owner/page.tsx');
const ui = read('src/app/owner/ui.tsx');
const api = read('src/app/api/owner/overview/route.ts');
const migration = read('supabase/migrations/0017_owner_dashboard_overview.sql');

test('owner page requires signed-in single active owner membership', () => {
  assert.match(page, /auth\.getUser\(\)/);
  assert.match(page, /is_active', true/);
  assert.match(page, /memberships\.length !== 1/);
  assert.match(page, /memberships\[0\]\.role !== 'owner'/);
});

test('owner overview API rejects non-owner roles and derives tenant from membership', () => {
  assert.match(api, /requireMembership\(\)/);
  assert.match(api, /membership\.role !== 'owner'/);
  assert.match(api, /p_restaurant_id: membership\.restaurant_id/);
  assert.match(api, /Cache-Control/);
});

test('database overview is owner-only and tenant-scoped', () => {
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /user_id = v_user and is_active = true/);
  assert.match(migration, /v_role is distinct from 'owner'::public\.member_role/);
  assert.match(migration, /where o\.restaurant_id = p_restaurant_id/);
  assert.match(migration, /payment_method = 'cash'/);
  assert.match(migration, /payment_method = 'counter'/);
  assert.match(migration, /payment_state = 'paid'/);
  assert.match(migration, /revoke all[\s\S]*from public, anon/);
});

test('owner dashboard presents operational, revenue, payment and navigation summaries', () => {
  for (const value of ['Today\'s orders', 'Today\'s paid revenue', 'Unpaid orders today', 'Active staff', 'Live order pipeline', 'Pay at Counter', '/staff/orders', '/manager/analytics']) assert.ok(ui.includes(value), `missing ${value}`);
  assert.match(ui, /setInterval\(load, 30000\)/);
  assert.match(ui, /not proof of payment/);
});
