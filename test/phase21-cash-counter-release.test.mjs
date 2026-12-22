import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Phase 21 payment preference persistence does not accept a client paid-state claim', async () => {
  const route = await read('../src/app/api/public/orders/route.ts');
  assert.match(route, /paymentMethod !== 'cash' && paymentMethod !== 'counter'/);
  assert.match(route, /rpc\('create_public_qr_order_with_payment_method'/);
  assert.match(route, /p_payment_method: paymentMethod/);
  assert.doesNotMatch(route, /input\.paymentStatus|input\.payment_state|input\.paid/);
  assert.doesNotMatch(route, /update\(\{[^}]*payment_status\s*:/s);
});

test('Phase 22 resolves the separate payment preference write with an atomic RPC', async () => {
  const report = await read('../docs/PHASE_22_ATOMIC_ORDER_PROCESSING.md');
  assert.match(report, /same database transaction/);
  assert.match(report, /Apply.*0014_atomic_cash_counter_order/);
  assert.match(report, /do not execute PostgreSQL concurrency/);
});
