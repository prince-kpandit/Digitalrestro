import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const script = 'scripts/staging-smoke.sh';
const source = fs.readFileSync(script, 'utf8');

test('Phase 19 staging probe refuses missing, insecure and credential-bearing targets', () => {
  for (const [url, expected] of [
    ['', /STAGING_BASE_URL is required/],
    ['http://staging.example.com', /must use HTTPS/],
    ['https://user:pass@staging.example.com', /clean HTTPS origin/],
    ['https://staging.example.com/path', /clean HTTPS origin/],
    ['https://staging.example.com?x=1', /clean HTTPS origin/],
  ]) {
    const result = spawnSync('bash', [script], { env: { ...process.env, STAGING_BASE_URL: url }, encoding: 'utf8' });
    assert.notEqual(result.status, 0, `unexpected success for ${url}`);
    assert.match(result.stderr, expected);
  }
});

test('Phase 19 staging probe rejects redirects and verifies response headers without exposing bodies', () => {
  assert.match(source, /--max-redirs 0/);
  assert.match(source, /--proto '=https'/);
  assert.match(source, /x-request-id/);
  assert.match(source, /X-Content-Type-Options/);
  assert.match(source, /cache-control:.*no-store/);
  assert.match(source, /--output \/dev\/null/);
  assert.match(source, /does not validate database queries, tenant isolation, payments, load capacity, or backup recovery/);
});

test('Phase 19 probe remains read-only and checks both liveness and readiness', () => {
  assert.match(source, /check_endpoint '\/api\/health' 200/);
  assert.match(source, /check_endpoint '\/api\/health\/ready' 200/);
  assert.doesNotMatch(source, /curl[^\n]*(--request|-X)[[:space:]]*(POST|PUT|PATCH|DELETE)/i);
});
