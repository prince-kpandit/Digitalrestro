import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/0012_tenant_rbac_lockdown.sql', import.meta.url), 'utf8');

test('RBAC migration removes broad member write policies', () => {
  for (const policy of [
    'tenant tables all', 'tenant categories all', 'tenant menu items all',
    'tenant sessions all', 'tenant orders all', 'tenant order items all',
    'tenant payments all',
  ]) assert.match(sql, new RegExp(`drop policy if exists "${policy}"`, 'i'));
});

test('payments and audit logs use manager-only read policies', () => {
  assert.match(sql, /tenant payments manager read[\s\S]*?is_restaurant_manager\(restaurant_id\)/i);
  assert.match(sql, /tenant audit manager read[\s\S]*?is_restaurant_manager\(restaurant_id\)/i);
});

test('authenticated clients cannot directly mutate core tenant tables', () => {
  assert.match(sql, /revoke insert, update, delete, truncate, references, trigger[\s\S]*?from anon, authenticated/i);
  assert.match(sql, /grant select on public\.restaurants, public\.restaurant_memberships/i);
});

test('manager helper requires an active owner or manager membership', () => {
  assert.match(sql, /m\.is_active = true[\s\S]*?m\.role in \('owner', 'manager'\)/i);
});
