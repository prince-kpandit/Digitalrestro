import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/0024_ai_restaurant_intelligence.sql', import.meta.url), 'utf8');
const route = readFileSync(new URL('../src/app/api/manager/ai-insights/route.ts', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/app/manager/analytics/ui.tsx', import.meta.url), 'utf8');

test('Phase 32 adds a tenant-scoped explainable insights RPC', () => {
  assert.match(migration, /get_ai_restaurant_insights/);
  assert.match(migration, /m\.restaurant_id = p_restaurant_id[\s\S]*m\.is_active = true[\s\S]*m\.role in \('owner', 'manager'\)/);
  assert.match(migration, /revoke all on function public\.get_ai_restaurant_insights\(uuid, integer\) from public, anon/i);
  assert.match(migration, /grant execute on function public\.get_ai_restaurant_insights\(uuid, integer\) to authenticated/i);
});

test('Phase 32 estimates product demand, peak hours and ingredient restock', () => {
  assert.match(migration, /product_demand_forecast/);
  assert.match(migration, /peak_order_hours/);
  assert.match(migration, /purchase_suggestions/);
  assert.match(migration, /recipe_ingredients/);
  assert.match(migration, /recipe_option_ingredients/);
  assert.match(migration, /timezone\(\(select r\.timezone/);
  assert.match(migration, /payment_state = 'paid'/);
});

test('Phase 32 API enforces owner or manager membership and disables caching', () => {
  assert.match(route, /requireMembership/);
  assert.match(route, /\['owner', 'manager'\]/);
  assert.match(route, /get_ai_restaurant_insights/);
  assert.match(route, /private, no-store/);
});

test('Phase 32 dashboard displays estimates with limitations', () => {
  assert.match(ui, /AI-assisted restaurant intelligence/);
  assert.match(ui, /Demand forecast/);
  assert.match(ui, /Peak order hours/);
  assert.match(ui, /Business recommendations/);
  assert.match(ui, /not guaranteed predictions or automatic purchase orders/);
});
