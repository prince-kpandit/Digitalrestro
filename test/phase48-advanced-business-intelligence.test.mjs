import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/0040_advanced_business_intelligence.sql', 'utf8');
const route = readFileSync('src/app/api/manager/advanced-insights/route.ts', 'utf8');
const component = readFileSync('src/app/manager/analytics/advanced-insights.tsx', 'utf8');

test('advanced intelligence is tenant scoped and owner/manager restricted', () => {
  assert.match(migration, /restaurant_memberships[\s\S]*m\.user_id=v_user[\s\S]*m\.role in \('owner','manager'\)/);
  assert.match(migration, /revoke all on function public\.get_advanced_business_intelligence\(uuid,integer\) from public,anon/i);
  assert.match(route, /\['owner', 'manager'\]/);
});
test('forecast uses paid orders and an explainable weekday history', () => {
  assert.match(migration, /payment_state='paid'/);
  assert.match(migration, /generate_series/);
  assert.match(migration, /extract\(dow from c.day\)/);
  assert.match(migration, /historical_samples/);
});
test('customer behaviour is aggregated without returning customer identifiers', () => {
  assert.match(migration, /count\(distinct customer_id\)/);
  assert.match(migration, /repeat_customer_rate_pct/);
  assert.doesNotMatch(migration, /jsonb_build_object\([^;]*customer_id/i);
});
test('manager analytics exposes the advanced insight panel', () => {
  assert.match(component, /Sales forecast & customer behaviour/);
  assert.match(component, /repeat_customer_rate_pct/);
  assert.match(readFileSync('src/app/manager/analytics/ui.tsx', 'utf8'), /<AdvancedInsights days=\{days\}/);
});
test('migration sequence ends at 0041 without gaps', () => {
  const files = readdirSync('supabase/migrations').filter(x => /^\d{4}_.*\.sql$/.test(x)).sort();
  assert.equal(files.length, 41);
  assert.deepEqual(files.map(f => Number(f.slice(0,4))), Array.from({length:41},(_,i)=>i+1));
});
