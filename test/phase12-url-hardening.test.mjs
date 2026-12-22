import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProviderUrl, getAppBaseUrl } from '../src/lib/security/urls.mjs';

test('provider URLs accept HTTPS hosts within the provider domain', () => {
  assert.equal(assertProviderUrl('https://dev.khalti.com/api/v2', 'khalti.com', 'https://dev.khalti.com').hostname, 'dev.khalti.com');
  assert.equal(assertProviderUrl('https://rc-epay.esewa.com.np/form', 'esewa.com.np', 'https://epay.esewa.com.np').hostname, 'rc-epay.esewa.com.np');
});

test('provider URLs reject HTTP, lookalike domains, credentials and query strings', () => {
  for (const value of [
    'http://dev.khalti.com/api/v2',
    'https://khalti.com.attacker.invalid/api/v2',
    'https://user:pass@khalti.com/api/v2',
    'https://khalti.com/api/v2?token=leak',
    'https://attacker.invalid/api/v2',
  ]) assert.throws(() => assertProviderUrl(value, 'khalti.com', 'https://dev.khalti.com/api/v2'));
});

test('production app base URL must be HTTPS and contain only an origin', () => {
  assert.equal(getAppBaseUrl('https://dine.example.com/', 'production'), 'https://dine.example.com');
  for (const value of ['http://dine.example.com', 'https://user:pass@dine.example.com', 'https://dine.example.com/path', 'https://dine.example.com/?next=https://evil.invalid']) {
    assert.throws(() => getAppBaseUrl(value, 'production'));
  }
});

test('development allows localhost HTTP but not arbitrary HTTP hosts', () => {
  assert.equal(getAppBaseUrl('http://localhost:3000', 'development'), 'http://localhost:3000');
  assert.throws(() => getAppBaseUrl('http://attacker.invalid', 'development'));
});
