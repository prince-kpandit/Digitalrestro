import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('readiness probe returns only a generic state and checks required production configuration', async () => {
  const source = await read('src/app/api/health/ready/route.ts');
  for (const key of [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
  ]) assert.ok(source.includes(key), `missing readiness requirement: ${key}`);
  assert.match(source, /configured \? 200 : 503/);
  assert.match(source, /status: configured \? 'ready' : 'not_ready'/);
  assert.doesNotMatch(source, /missingKeys|process\.env\[key\].*Response/);
});

test('middleware generates a new request ID instead of trusting a supplied one', async () => {
  const source = await read('middleware.ts');
  assert.match(source, /crypto\.randomUUID\(\)/);
  assert.match(source, /requestHeaders\.set\('x-request-id', requestId\)/);
  assert.match(source, /response\.headers\.set\('x-request-id', requestId\)/);
});

test('deployment preflight never prints secret values', async () => {
  const source = await read('scripts/preflight.sh');
  assert.match(source, /is set/);
  assert.match(source, /No secret values were printed/);
  assert.doesNotMatch(source, /printf[^\n]*\$\{!name\}/);
});

test('operations guide distinguishes liveness from configuration readiness', async () => {
  const source = await read('docs/PHASE_6_DEPLOYMENT_OPERATIONS.md');
  assert.match(source, /liveness probe/);
  assert.match(source, /configuration readiness probe/);
  assert.match(source, /does not prove provider\/database connectivity/);
});
