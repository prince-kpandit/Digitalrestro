import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeEsewaCallbackPayload } from '../src/lib/payments/verification.mjs';

const encode = (value) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64');

test('eSewa callback decoder accepts a canonical base64 JSON object', () => {
  const payload = { status: 'COMPLETE', transaction_uuid: 'order-123', total_amount: '125.00' };
  assert.deepEqual(decodeEsewaCallbackPayload(encode(payload)), payload);
});

test('eSewa callback decoder rejects malformed, non-canonical and oversized encodings', () => {
  for (const value of ['', '%%%=', 'eyJ4IjoxfQ', 'eyJ4IjoxfQ==\n', Buffer.from('[]').toString('base64'), Buffer.from('null').toString('base64'), Buffer.from('"text"').toString('base64'), Buffer.from('{bad json').toString('base64')]) {
    assert.throws(() => decodeEsewaCallbackPayload(value));
  }
  assert.throws(() => decodeEsewaCallbackPayload('A'.repeat(12_004)));
});

test('payment provider requests have a bounded network timeout', async () => {
  const source = await readFile(new URL('../src/lib/payments/khalti.ts', import.meta.url), 'utf8');
  assert.equal((source.match(/AbortSignal\.timeout\(10_000\)/g) || []).length, 2);
  const route = await readFile(new URL('../src/app/api/payments/esewa/verify/route.ts', import.meta.url), 'utf8');
  assert.match(route, /AbortSignal\.timeout\(10_000\)/);
});

test('eSewa verification route uses strict callback decoding before signature validation', async () => {
  const route = await readFile(new URL('../src/app/api/payments/esewa/verify/route.ts', import.meta.url), 'utf8');
  assert.match(route, /decodeEsewaCallbackPayload\(encoded\)/);
  assert.doesNotMatch(route, /Buffer\.from\(encoded,\s*'base64'\)/);
});
