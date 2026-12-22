import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const page = read('src/app/staff/orders/page.tsx');
const board = read('src/app/kitchen/ui.tsx');
const ordersApi = read('src/app/api/kitchen/orders/route.ts');
const transitionApi = read('src/app/api/kitchen/transition/route.ts');
const migration = read('supabase/migrations/0016_staff_order_dashboard_access.sql');

test('staff order dashboard requires a signed-in active single-restaurant membership', () => {
  assert.match(page, /auth\.getUser\(\)/);
  assert.match(page, /is_active', true/);
  assert.match(page, /memberships\.length !== 1/);
  assert.match(page, /'staff'/);
});

test('dashboard shows order state, payment preference, settlement state and total', () => {
  assert.match(board, /payment_method/);
  assert.match(board, /payment_state/);
  assert.match(board, /total_minor/);
  assert.match(board, /Pay at Counter/);
  assert.match(board, /api\/staff\/payments\/confirm/);
  assert.match(board, /Confirm cash received/);
  assert.match(board, /Confirm payment received at counter/);
});

test('dashboard supports accept, reject, prepare, ready and served transitions', () => {
  assert.match(board, /placed: 'accepted'/);
  assert.match(board, /transition\(o\.id, 'cancelled'\)/);
  assert.match(board, /preparing: 'ready'/);
  assert.match(board, /ready: 'served'/);
});

test('order APIs allow staff but preserve tenant membership checks', () => {
  assert.match(ordersApi, /requireMembership\(\)/);
  assert.match(ordersApi, /'staff'/);
  assert.match(transitionApi, /requireMembership\(\)/);
  assert.match(transitionApi, /'staff'/);
});

test('database transition remains tenant-scoped, row-locked, idempotent and audited', () => {
  assert.match(migration, /user_id = v_user and is_active/);
  assert.match(migration, /v_role not in \(.*'staff'.*'kitchen'.*\)/);
  assert.match(migration, /for update/);
  assert.match(migration, /on conflict\(restaurant_id,idempotency_key\) do nothing/);
  assert.match(migration, /order\.state\.transition/);
  assert.match(migration, /revoke all[\s\S]*from public, anon/);
});
