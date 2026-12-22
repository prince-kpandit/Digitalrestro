import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const rateLimit = await readFile(new URL('../src/lib/security/rate-limit.ts', import.meta.url), 'utf8');
const admin = await readFile(new URL('../src/lib/supabase/admin.ts', import.meta.url), 'utf8');
const loadScript = await readFile(new URL('../loadtest/k6-smoke.js', import.meta.url), 'utf8');
const wrapper = await readFile(new URL('../scripts/load-test.sh', import.meta.url), 'utf8');
const docs = await readFile(new URL('../docs/PHASE_15_PERFORMANCE_AND_SCALABILITY.md', import.meta.url), 'utf8');

test('rate limiter uses a single atomic Redis Lua increment and expiry operation', () => {
  assert.match(rateLimit, /EVAL/);
  assert.match(rateLimit, /redis\.call\('INCR'/);
  assert.match(rateLimit, /redis\.call\('EXPIRE'/);
  assert.doesNotMatch(rateLimit, /\/pipeline/);
  assert.match(rateLimit, /AbortSignal\.timeout\(2500\)/);
});

test('service-role Supabase client is reused within a warm process', () => {
  assert.match(admin, /let adminClient: SupabaseClient \| undefined/);
  assert.match(admin, /if \(adminClient\) return adminClient/);
  assert.match(admin, /adminClient = createSupabaseClient/);
  assert.match(admin, /server-only/);
});

test('k6 test is limited to health probes and enforces latency/error thresholds', () => {
  assert.match(loadScript, /\/api\/health/);
  assert.match(loadScript, /\/api\/health\/dependencies/);
  assert.match(loadScript, /p\(95\)<1000/);
  assert.match(loadScript, /p\(99\)<2000/);
  assert.doesNotMatch(loadScript, /\/api\/payments|\/api\/public\/orders/);
});

test('load-test wrapper requires explicit consent, HTTPS, and exact host allowlist', () => {
  assert.match(wrapper, /ALLOW_LOAD_TEST/);
  assert.match(wrapper, /https:\/\//);
  assert.match(wrapper, /LOAD_TEST_ALLOWED_HOSTS/);
  assert.match(wrapper, /Refusing target host/);
});

test('performance runbook does not claim live throughput or production approval', () => {
  assert.match(docs, /No live performance result is claimed/);
  assert.match(docs, /Do not run against production/);
  assert.match(docs, /does not simulate real QR ordering/);
});
