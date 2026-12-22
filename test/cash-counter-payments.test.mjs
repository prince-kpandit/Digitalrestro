import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('QR order API accepts only cash and counter payment preferences and persists choice', async () => {
  const source = await read('../src/app/api/public/orders/route.ts');
  assert.match(source, /paymentMethod !== 'cash' && paymentMethod !== 'counter'/);
  assert.match(source, /rpc\('create_public_qr_order_with_payment_method'/);
  assert.match(source, /p_payment_method: paymentMethod/);
  assert.doesNotMatch(source, /\.update\(\{\s*payment_method:/);
});

test('QR menu exposes only cash and pay-at-counter choices with digital instructions', async () => {
  const source = await read('../src/app/r/[slug]/MenuClient.tsx');
  assert.match(source, /value="cash"/);
  assert.match(source, /value="counter"/);
  assert.match(source, /complete it directly with restaurant staff at the counter/);
});

test('Khalti and eSewa online initiation and callback endpoints are disabled', async () => {
  for (const path of [
    '../src/app/api/payments/khalti/initiate/route.ts',
    '../src/app/api/payments/khalti/verify/route.ts',
    '../src/app/api/payments/esewa/initiate/route.ts',
    '../src/app/api/payments/esewa/verify/route.ts',
  ]) {
    const source = await read(path);
    assert.match(source, /status: 410/);
    assert.match(source, /Online payments are disabled/);
  }
});

test('database stores only cash or counter as payment preference', async () => {
  const migration = await read('../supabase/migrations/0013_cash_and_counter_payments.sql');
  assert.match(migration, /payment_method in \('cash', 'counter'\)/);
  assert.match(migration, /Never proof of payment/);
});
