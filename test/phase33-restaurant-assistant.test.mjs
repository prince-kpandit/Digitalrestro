import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync(new URL('../src/app/api/manager/assistant/route.ts', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/app/manager/assistant/assistant.tsx', import.meta.url), 'utf8');
const analyticsUi = readFileSync(new URL('../src/app/manager/analytics/ui.tsx', import.meta.url), 'utf8');

test('Phase 33 assistant is authenticated and restricted to owner/manager', () => {
  assert.match(route, /requireMembership\(\)/);
  assert.match(route, /\['owner', 'manager'\]/);
  assert.match(route, /membership\.restaurant_id/);
  assert.match(route, /private, no-store, max-age=0/);
});

test('Phase 33 assistant validates bounded user questions and period', () => {
  assert.match(route, /question\.length < 2 \|\| question\.length > 300/);
  assert.match(route, /\[7, 30, 90\]\.includes\(rawDays\)/);
  assert.match(route, /get_business_intelligence/);
  assert.match(route, /get_ai_restaurant_insights/);
});

test('Phase 33 assistant answers supported business intents from recorded data', () => {
  for (const term of ['inventory', 'product', 'peak', 'recommend', 'paid_order_count']) assert.ok(route.includes(term));
  assert.match(route, /not net profit/);
  assert.match(route, /rule-based business assistant/);
});

test('Phase 33 assistant UI offers prompts, input and source attribution', () => {
  assert.match(ui, /Ask about your restaurant/);
  assert.match(ui, /Which food items are selling best/);
  assert.match(ui, /Source:/);
  assert.match(ui, /maxLength=\{300\}/);
  assert.match(analyticsUi, /<RestaurantAssistant days=\{days\} \/>/);
});

test('Phase 33 assistant bounds incoming JSON payload size', () => {
  assert.match(route, /readJsonBody\(request, 4_096\)/);
  assert.match(route, /status: parsed\.reason === 'too_large' \? 413 : 400/);
});
