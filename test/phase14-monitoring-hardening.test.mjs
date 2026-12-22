import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const dependencyHealth = await readFile(new URL('../src/app/api/health/dependencies/route.ts', import.meta.url), 'utf8');
const middleware = await readFile(new URL('../middleware.ts', import.meta.url), 'utf8');
const nextConfig = await readFile(new URL('../next.config.ts', import.meta.url), 'utf8');
const operations = await readFile(new URL('../docs/PHASE_14_MONITORING_AND_RECOVERY.md', import.meta.url), 'utf8');

test('dependency health endpoint requires a strong bearer token and constant-time comparison', () => {
  assert.match(dependencyHealth, /HEALTHCHECK_TOKEN/);
  assert.match(dependencyHealth, /expected\.length < 32/);
  assert.match(dependencyHealth, /timingSafeEqual/);
  assert.match(dependencyHealth, /status: 'unauthorized'/);
});

test('dependency health checks Supabase and Redis with bounded timeouts', () => {
  assert.match(dependencyHealth, /checkSupabase/);
  assert.match(dependencyHealth, /checkRedis/);
  assert.match(dependencyHealth, /AbortSignal\.timeout\(timeoutMs\)/);
  assert.match(dependencyHealth, /Promise\.all/);
  assert.match(dependencyHealth, /payload\.result === 'PONG'/);
});

test('health response does not expose provider URLs, bodies, or error details', () => {
  assert.match(dependencyHealth, /dependencies: \{ supabase, redis \}/);
  assert.match(dependencyHealth, /Cache-Control.*no-store/);
  assert.doesNotMatch(dependencyHealth, /console\.(log|error)/);
});

test('middleware adds baseline browser security headers and production HSTS', () => {
  for (const header of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy']) {
    assert.match(middleware, new RegExp(header));
  }
  assert.doesNotMatch(middleware, /Strict-Transport-Security/);
  assert.match(nextConfig, /Strict-Transport-Security/);
  assert.match(nextConfig, /NODE_ENV === 'production'/);
});

test('operations runbook documents external alerting and honest probe semantics', () => {
  assert.match(operations, /HEALTHCHECK_TOKEN/);
  assert.match(operations, /dependency health/);
  assert.match(operations, /cannot activate/);
  assert.match(operations, /rollback/);
});
