import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0027_marketing_campaign_automation.sql', import.meta.url), 'utf8');
const managerRoute = readFileSync(new URL('../src/app/api/manager/offers/route.ts', import.meta.url), 'utf8');
const managerPage = readFileSync(new URL('../src/app/manager/offers/page.tsx', import.meta.url), 'utf8');
const profileRoute = readFileSync(new URL('../src/app/api/customer/profile/route.ts', import.meta.url), 'utf8');
const preferences = readFileSync(new URL('../src/app/customer/marketing-preferences.tsx', import.meta.url), 'utf8');

test('Marketing opt-in is explicit, defaults off, and birthday is optional', () => {
  assert.match(migration, /marketing_opt_in boolean not null default false/);
  assert.match(migration, /birthday date/);
  assert.match(profileRoute, /input\.marketingOptIn === undefined/);
  assert.match(profileRoute, /existing\?\.display_name/);
  assert.match(profileRoute, /birthday/);
  assert.match(preferences, /withdraw consent at any time/);
});
test('Campaign types are constrained and manager-created within the tenant', () => {
  assert.match(migration, /campaign_type in \('standard','happy_hour','birthday','first_order','returning'\)/);
  assert.match(managerRoute, /campaign_type: campaignType/);
  assert.match(managerRoute, /requireMembership\('manage_offers'\)/);
  assert.match(managerPage, /Birthday offer/);
  assert.match(managerPage, /Happy hour/);
});
test('Campaign dispatcher is service-role-only, consent-gated and idempotent', () => {
  assert.match(migration, /coalesce\(auth\.role\(\),'\'\) <> 'service_role'/);
  assert.match(migration, /cp\.marketing_opt_in = true/);
  assert.match(migration, /on conflict\(restaurant_id,dedupe_key\) do nothing/);
  assert.match(migration, /grant execute on function public\.enqueue_marketing_campaign_notifications\(integer\) to service_role/);
  assert.match(migration, /'marketing_campaign'/);
});
test('Marketing notifications queue without pretending a provider has sent them', () => {
  assert.match(migration, /delivery remains the responsibility of a configured worker\/provider/);
  assert.match(migration, /A separate configured provider worker performs delivery/);
});
