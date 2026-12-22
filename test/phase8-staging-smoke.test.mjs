import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const script = 'scripts/staging-smoke.sh';

test('staging smoke script requires an HTTPS staging URL and never accepts embedded credentials', () => {
  const missing = spawnSync('bash', [script], { env: { ...process.env, STAGING_BASE_URL: '' }, encoding: 'utf8' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /STAGING_BASE_URL is required/);

  const http = spawnSync('bash', [script], { env: { ...process.env, STAGING_BASE_URL: 'http://staging.example' }, encoding: 'utf8' });
  assert.notEqual(http.status, 0);
  assert.match(http.stderr, /must use HTTPS/);

  const credentials = spawnSync('bash', [script], { env: { ...process.env, STAGING_BASE_URL: 'https://user:pass@staging.example' }, encoding: 'utf8' });
  assert.notEqual(credentials.status, 0);
  assert.match(credentials.stderr, /embedded credentials/);
});

test('staging smoke script checks liveness and readiness without printing response bodies', () => {
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /\/api\/health/);
  assert.match(source, /\/api\/health\/ready/);
  assert.match(source, /--output \/dev\/null/);
  assert.match(source, /does not validate database queries, payments, RLS, load capacity, or backup recovery/);
});

test('package exposes a staging smoke command', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.scripts['staging:smoke'], 'bash scripts/staging-smoke.sh');
});

test('readiness gate requires configured email delivery and a strong cron secret', () => {
  const source = fs.readFileSync('src/app/api/health/ready/route.ts', 'utf8');
  assert.match(source, /RESEND_API_KEY/);
  assert.match(source, /NOTIFICATION_FROM_EMAIL/);
  assert.match(source, /CRON_SECRET/);
  assert.match(source, /length[^\n]*>= 32/);
});
