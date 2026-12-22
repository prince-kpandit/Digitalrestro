import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Phase 31 report RPC restricts report types and owner/manager roles', () => {
  const sql = read('supabase/migrations/0023_advanced_reports_exports.sql');
  assert.match(sql, /get_restaurant_report\(\s*p_restaurant_id uuid, p_report_type text, p_days integer/i);
  assert.match(sql, /v_role not in \('owner','manager'\)/i);
  for (const type of ['sales', 'products', 'inventory', 'wastage', 'expenses']) assert.match(sql, new RegExp(`p_report_type='${type}'`));
  assert.match(sql, /revoke all on function public\.get_restaurant_report[\s\S]*from public,anon/i);
  assert.match(sql, /grant execute on function public\.get_restaurant_report[\s\S]*to authenticated/i);
});

test('Phase 31 export route derives restaurant from active membership and validates query', () => {
  const route = read('src/app/api/manager/reports/export/route.ts');
  assert.match(route, /requireMembership\(\)/);
  assert.match(route, /membership\.restaurant_id/);
  assert.match(route, /\['owner', 'manager'\]/);
  assert.match(route, /\['sales', 'products', 'inventory', 'wastage', 'expenses'\]/);
  assert.match(route, /\[7, 30, 90\]/);
  assert.match(route, /text\/csv/);
  assert.match(route, /replaceAll\('\"', '\"\"'\)/);
  assert.match(route, /Cache-Control/);
});

test('Phase 31 analytics UI exposes five CSV report downloads', () => {
  const ui = read('src/app/manager/analytics/ui.tsx');
  for (const type of ['sales', 'products', 'inventory', 'wastage', 'expenses']) assert.match(ui, new RegExp(`\\['${type}'`));
  assert.match(ui, /days=\$\{days\}/);
});
