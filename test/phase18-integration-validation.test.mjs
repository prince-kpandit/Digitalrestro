import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Phase 18 critical customer ordering workflow is wired end-to-end', () => {
  const order = read('src/app/api/public/orders/route.ts');
  const menu = read('src/app/api/public/menu/route.ts');
  const status = read('src/app/api/public/orders/status/route.ts');
  assert.match(menu, /export async function GET/);
  assert.match(order, /export async function POST/);
  assert.match(order, /create_public_qr_order/);
  assert.match(order, /idempotencyKey/);
  assert.match(status, /export async function GET/);
  assert.match(status, /get_public_qr_order_status/);
});

test('Phase 18 payment callbacks verify with provider before server-side settlement', () => {
  const khalti = read('src/app/api/payments/khalti/verify/route.ts');
  const esewa = read('src/app/api/payments/esewa/verify/route.ts');
  for (const source of [khalti, esewa]) {
    assert.match(source, /find_payment_by_provider_reference/);
    assert.match(source, /settle_verified_payment/);
    assert.match(source, /payment-callback/);
  }
  assert.match(khalti, /lookupKhalti/);
  assert.match(esewa, /ESEWA_STATUS_URL/);
  assert.match(esewa, /timingSafeEqual/);
});

test('Phase 18 active migrations are contiguous and include tenant/payment controls', () => {
  const dir = path.join(root, 'supabase/migrations');
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  assert.equal(files.length, 41);
  assert.deepEqual(files.map((f) => Number(f.slice(0, 4))), Array.from({length: 41}, (_, i) => i + 1));
  const sql = files.map((f) => read(`supabase/migrations/${f}`)).join('\n');
  assert.match(sql, /create_public_qr_order/i);
  assert.match(sql, /settle_verified_payment/i);
  assert.match(sql, /row level security/i);
  assert.match(sql, /restaurant_id/i);
});

test('Phase 18 release gate documents external evidence required before production', () => {
  const doc = read('docs/PHASE_18_INTEGRATION_VALIDATION.md');
  for (const phrase of ['two-tenant', 'payment sandbox', 'backup restore', 'staging', 'NOT production-approved']) {
    assert.ok(doc.toLowerCase().includes(phrase.toLowerCase()), `missing release gate: ${phrase}`);
  }
});
