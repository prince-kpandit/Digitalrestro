import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const migration = readFileSync('supabase/migrations/0038_loyalty_membership_tiers.sql', 'utf8');
const owner = readFileSync('src/app/api/owner/loyalty-tiers/route.ts', 'utf8');
const rewards = readFileSync('src/app/api/customer/rewards/route.ts', 'utf8');
test('membership tiers are tenant-scoped with RLS and manager-only writes', () => {
  assert.match(migration, /alter table public\.loyalty_membership_tiers enable row level security/i);
  assert.match(migration, /m\.restaurant_id=loyalty_membership_tiers\.restaurant_id/);
  assert.match(migration, /m\.role in \('owner','manager'\)/);
  assert.match(migration, /min_lifetime_points integer not null check/);
});
test('owner API validates tier data and scopes updates to active restaurant', () => {
  assert.match(owner, /requireMembership/);
  assert.match(owner, /membership\.restaurant_id/);
  assert.match(owner, /Number\.isInteger\(body\.minLifetimePoints\)/);
  assert.match(owner, /body\.id\).*eq\('restaurant_id', membership\.restaurant_id\)/);
});
test('customer rewards derive tier from lifetime earned points, not spendable balance', () => {
  assert.match(rewards, /entry_type', 'earned'/);
  assert.match(rewards, /lifetimeEarnedPoints/);
  assert.match(rewards, /membershipTier/);
  assert.match(rewards, /private, no-store/);
});
test('migration sequence ends at 0041 without gaps', () => {
  const files = readdirSync('supabase/migrations').filter((x) => /^\d{4}_.*\.sql$/.test(x)).sort();
  assert.equal(files.length, 41);
  assert.deepEqual(files.map((f) => Number(f.slice(0,4))), Array.from({length:41}, (_,i)=>i+1));
});
