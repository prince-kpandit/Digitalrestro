import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Phase 20 tenant audit checks authenticated tenant-scoped policies on core tables', () => {
  const sql = read('scripts/tenant-isolation-audit.sql');
  for (const table of ['restaurant_tables','menu_categories','menu_items','table_sessions','orders','order_items','payments','audit_logs']) {
    assert.ok(sql.includes(`'${table}'`), `missing ${table}`);
  }
  assert.match(sql, /pg_policies/);
  assert.match(sql, /is_restaurant_member/);
  assert.match(sql, /is_restaurant_manager/);
});

test('Phase 20 audit enforces unique provider transaction IDs and server-only settlement', () => {
  const sql = read('scripts/tenant-isolation-audit.sql');
  assert.match(sql, /payments_provider_transaction_uidx/);
  assert.match(sql, /has_function_privilege\('anon'.*settle_verified_payment/s);
  assert.match(sql, /has_function_privilege\('authenticated'.*settle_verified_payment/s);
  assert.match(sql, /has_function_privilege\('service_role'.*settle_verified_payment/s);
});

test('Phase 20 database audit command is wired and fails closed without staging URL', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['db:tenant-audit'], 'bash scripts/tenant-isolation-audit.sh');
  const runner = read('scripts/tenant-isolation-audit.sh');
  assert.match(runner, /SUPABASE_DB_URL is required/);
  assert.match(runner, /ON_ERROR_STOP=1/);
});
