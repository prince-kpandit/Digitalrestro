import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const script = 'scripts/preflight.sh';

test('production preflight rejects HTTP app URLs without requiring online payment credentials', async () => {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'placeholder',
    SUPABASE_SERVICE_ROLE_KEY: 'placeholder',
    UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'placeholder',
    APP_BASE_URL: 'http://example.com',
    KHALTI_API_BASE: 'https://dev.khalti.com/api/v2',
    ESEWA_FORM_URL: 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
    ESEWA_STATUS_URL: 'https://rc.esewa.com.np/api/epay/transaction/status/',
  };
  await assert.rejects(run('bash', [script], { env }), (error) => {
    const output = `${error.stdout || ''}${error.stderr || ''}`;
    assert.match(output, /APP_BASE_URL must use HTTPS/);
    assert.doesNotMatch(output, /KHALTI|eSewa|ESEWA/);
    assert.doesNotMatch(output, /placeholder/);
    return true;
  });
});

test('production preflight accepts HTTPS app URL with online payment credentials omitted', async () => {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'placeholder',
    SUPABASE_SERVICE_ROLE_KEY: 'placeholder',
    UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'placeholder',
    APP_BASE_URL: 'https://app.example.com',
  };
  const result = await run('bash', [script], { env });
  assert.match(result.stdout, /Preflight passed/);
  assert.doesNotMatch(result.stdout, /placeholder/);
});
