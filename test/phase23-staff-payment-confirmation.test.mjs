import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync(new URL('../src/app/api/staff/payments/confirm/route.ts', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/0015_staff_cash_counter_payment_confirmation.sql', import.meta.url), 'utf8');

test('staff payment endpoint requires active membership and excludes kitchen role', () => {
  assert.match(route, /requireMembership\(\)/);
  assert.match(route, /\['owner', 'manager', 'staff'\]/);
  assert.doesNotMatch(route, /'kitchen'/);
});

test('payment confirmation accepts only cash or counter and validates request identifiers', () => {
  assert.match(route, /\['cash', 'counter'\]/);
  assert.match(route, /IDEMPOTENCY/);
  assert.match(route, /UUID\.test/);
});

test('database confirmation enforces active tenant staff membership', () => {
  assert.match(migration, /m\.is_active = true and m\.role in \('owner', 'manager', 'staff'\)/);
  assert.match(migration, /auth\.uid\(\)/);
});

test('payment and order settlement are atomic and auditable', () => {
  assert.match(migration, /for update/);
  assert.match(migration, /insert into public\.payments/);
  assert.match(migration, /update public\.orders set payment_state = 'paid'/);
  assert.match(migration, /staff_payment_confirmed/);
});

test('duplicate settlement and wrong payment method are rejected', () => {
  assert.match(migration, /order already paid/);
  assert.match(migration, /payment method does not match guest selection/);
  assert.match(migration, /v_existing_order_id = p_order_id/);
});

test('only authenticated staff can execute the confirmation RPC', () => {
  assert.match(migration, /revoke all on function public\.confirm_cash_counter_payment[\s\S]*from public, anon/);
  assert.match(migration, /to authenticated/);
});
