import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readJsonBody } from '../src/lib/security/request-body.mjs';

const esewa = await readFile(new URL('../src/app/api/payments/esewa/initiate/route.ts', import.meta.url), 'utf8');
const khalti = await readFile(new URL('../src/app/api/payments/khalti/initiate/route.ts', import.meta.url), 'utf8');
const admin = await readFile(new URL('../src/lib/supabase/admin.ts', import.meta.url), 'utf8');
const rbac = await readFile(new URL('../supabase/migrations/0012_tenant_rbac_lockdown.sql', import.meta.url), 'utf8');
const paymentHardening = await readFile(new URL('../supabase/migrations/0010_production_security_hardening.sql', import.meta.url), 'utf8');

test('bounded JSON reader rejects oversized declared content length before reading', async () => {
  const request = new Request('https://example.test', { method: 'POST', headers: { 'content-length': '9000' }, body: '{"a":1}' });
  assert.deepEqual(await readJsonBody(request, 8192), { ok: false, reason: 'too_large' });
});

test('bounded JSON reader enforces byte limit even without content-length', async () => {
  const body = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"x":"123456"}')); controller.close(); } });
  const request = new Request('https://example.test', { method: 'POST', body, duplex: 'half' });
  assert.deepEqual(await readJsonBody(request, 8), { ok: false, reason: 'too_large' });
});

test('bounded JSON reader accepts valid JSON and rejects malformed UTF-8/JSON', async () => {
  const valid = new Request('https://example.test', { method: 'POST', body: '{"orderId":"abc"}' });
  assert.deepEqual(await readJsonBody(valid, 100), { ok: true, value: { orderId: 'abc' } });
  const invalid = new Request('https://example.test', { method: 'POST', body: '{bad' });
  assert.deepEqual(await readJsonBody(invalid, 100), { ok: false, reason: 'invalid_json' });
});

test('payment initiation routes use streaming bounded JSON parsing', () => {
  for (const route of [esewa, khalti]) {
    assert.match(route, /readJsonBody\(req, 8_192\)/);
    assert.doesNotMatch(route, /await req\.json\(\)/);
  }
});

test('service-role client remains server-only and tenant writes stay RPC-gated', () => {
  assert.match(admin, /server-only/);
  assert.match(rbac, /revoke insert, update, delete, truncate, references, trigger[\s\S]*from anon, authenticated/);
  assert.match(paymentHardening, /grant execute on function public\.settle_verified_payment[\s\S]*to service_role/);
  assert.match(paymentHardening, /payments_provider_transaction_uidx/);
});
