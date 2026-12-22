import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0034_financial_reconciliation_analytics.sql', import.meta.url), 'utf8');
const route = readFileSync(new URL('../src/app/api/manager/financial-reconciliation/route.ts', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/app/manager/analytics/financial-reconciliation.tsx', import.meta.url), 'utf8');
const analytics = readFileSync(new URL('../src/app/manager/analytics/ui.tsx', import.meta.url), 'utf8');
test('financial reconciliation is tenant-scoped to active owners and managers', () => {
  assert.match(migration, /restaurant_memberships[\s\S]*role in \('owner','manager'\)/i);
  assert.match(migration, /p_restaurant_id/); assert.match(migration, /revoke all on function public\.get_financial_reconciliation[\s\S]*from public,anon/i);
  assert.match(route, /requireMembership/); assert.match(route, /membership\.restaurant_id/);
});
test('only staff-confirmed paid orders count as collected revenue', () => {
  assert.match(migration, /payment_state='paid' and state<>'cancelled'/i);
  assert.match(migration, /payment_method='cash'/i); assert.match(migration, /payment_method='counter'/i);
  assert.match(migration, /payment_state<>'paid' and state<>'cancelled'/i);
});
test('report includes cash/counter split, outstanding, cancelled and issued invoice metrics', () => {
  for (const key of ['cash_paid_minor','counter_paid_minor','outstanding_minor','cancelled_value_minor','issued_invoices','daily']) assert.ok(migration.includes(`'${key}'`) || migration.includes(`${key},`), `missing ${key}`);
  assert.match(ui, /Cash received/); assert.match(ui, /Paid at counter/); assert.match(ui, /Outstanding orders/);
  assert.match(analytics, /FinancialReconciliation days=/);
});
test('migration sequence ends at 0041 without gaps', () => {
  const files = readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter(x => /^\d{4}_.*\.sql$/.test(x)).sort();
  assert.equal(files.length, 41); assert.deepEqual(files.map(f => Number(f.slice(0,4))), Array.from({length:41}, (_,i)=>i+1));
});
