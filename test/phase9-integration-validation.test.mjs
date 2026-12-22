import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('database audit checks RLS and direct-write privileges on every core tenant table', async () => {
  const sql = await read('scripts/verify-db-security.sql');
  for (const table of ['restaurants', 'restaurant_memberships', 'restaurant_tables', 'menu_categories', 'menu_items', 'table_sessions', 'orders', 'order_items', 'payments', 'audit_logs']) {
    assert.ok(sql.includes(`'${table}'`), `missing core table ${table}`);
  }
  assert.match(sql, /c\.relrowsecurity/);
  assert.match(sql, /has_table_privilege\('authenticated'[\s\S]*?'DELETE'\)/);
  assert.match(sql, /has_table_privilege\('anon'[\s\S]*?'DELETE'\)/);
});

test('database audit checks server-only QR and payment RPC grants', async () => {
  const sql = await read('scripts/verify-db-security.sql');
  for (const fn of ['get_public_qr_menu', 'create_public_qr_order', 'get_public_qr_order_status', 'get_public_qr_offers', 'submit_public_order_review', 'settle_verified_payment']) {
    assert.ok(sql.includes(`public.${fn}(`), `missing restricted function ${fn}`);
  }
  assert.match(sql, /has_function_privilege\('service_role'[\s\S]*?'EXECUTE'\)/);
  assert.match(sql, /has_function_privilege\('authenticated'[\s\S]*?'EXECUTE'\)/);
});

test('database audit runner fails safely without a staging connection string', async () => {
  const script = await read('scripts/verify-db-security.sh');
  assert.match(script, /SUPABASE_DB_URL is required/);
  assert.match(script, /psql .*ON_ERROR_STOP/);
  assert.match(script, /set -euo pipefail/);
});

test('package exposes the database security audit command and documentation warns about its limits', async () => {
  const pkg = JSON.parse(await read('package.json'));
  assert.equal(pkg.scripts['db:security-audit'], 'bash scripts/verify-db-security.sh');
  const docs = await read('docs/PHASE_9_INTEGRATION_VALIDATION.md');
  assert.match(docs, /read-only/);
  assert.match(docs, /role matrix/i);
  assert.match(docs, /NOT APPROVED FOR PRODUCTION/);
  await access(new URL('../scripts/verify-db-security.sql', import.meta.url));
});
