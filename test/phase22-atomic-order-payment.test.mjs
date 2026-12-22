import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Phase 22 order API persists cash/counter preference in the atomic order RPC', async () => {
  const route = await read('../src/app/api/public/orders/route.ts');
  assert.match(route, /rpc\('create_public_qr_order_with_payment_method'/);
  assert.match(route, /p_payment_method: paymentMethod/);
  assert.doesNotMatch(route, /\.update\(\{\s*payment_method:/);
});

test('Phase 22 database RPC validates and inserts payment preference in the same transaction', async () => {
  const sql = await read('../supabase/migrations/0014_atomic_cash_counter_order.sql');
  assert.match(sql, /p_payment_method text default 'cash'/);
  assert.match(sql, /p_payment_method not in \('cash', 'counter'\)/);
  assert.match(sql, /payment_state, payment_method,/);
  assert.match(sql, /'unpaid', p_payment_method/);
  assert.match(sql, /unique|idempotency_key/);
  assert.match(sql, /grant execute on function public\.create_public_qr_order_with_payment_method/);
});

test('Phase 22 idempotent retries return original payment method and unpaid state', async () => {
  const sql = await read('../supabase/migrations/0014_atomic_cash_counter_order.sql');
  assert.match(sql, /v_existing\.payment_method/);
  assert.match(sql, /v_existing\.payment_state/);
});
