import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0025_customer_loyalty.sql', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../src/app/api/customer/profile/route.ts', import.meta.url), 'utf8');
const claim = readFileSync(new URL('../src/app/api/customer/orders/claim/route.ts', import.meta.url), 'utf8');
const orders = readFileSync(new URL('../src/app/api/customer/orders/route.ts', import.meta.url), 'utf8');
const favorites = readFileSync(new URL('../src/app/api/customer/favorites/route.ts', import.meta.url), 'utf8');
const rewards = readFileSync(new URL('../src/app/api/customer/rewards/route.ts', import.meta.url), 'utf8');
const signIn = readFileSync(new URL('../src/app/customer/sign-in/page.tsx', import.meta.url), 'utf8');

test('Phase 34 customer data is scoped to authenticated user with RLS', () => {
  for (const table of ['customer_profiles','customer_favorites','loyalty_rewards','loyalty_transactions']) assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
  assert.match(migration, /user_id = auth\.uid\(\)/);
  assert.match(migration, /customer_id = auth\.uid\(\)/);
  assert.match(migration, /customer_orders_history_read/);
});
test('Customer order claiming requires authenticated user and matching restaurant QR', () => {
  assert.match(migration, /create or replace function public\.customer_claim_order/);
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /r\.slug=lower\(p_slug\).*t\.public_qr_token=p_qr_token/s);
  assert.match(claim, /supabase\.auth\.getUser\(\)/);
  assert.match(claim, /customer_claim_order/);
});
test('Loyalty points accrue only for paid and served orders and redemption is transactional', () => {
  assert.match(migration, /new\.state in \('served','closed'\) and new\.payment_state='paid'/);
  assert.match(migration, /unique\(order_id, entry_type\)/);
  assert.match(migration, /customer_redeem_loyalty_reward/);
  assert.match(migration, /Insufficient loyalty points/);
  assert.match(migration, /for update/);
});
test('Customer APIs authenticate and avoid caching private customer data', () => {
  for (const source of [profile, orders, favorites, rewards]) assert.match(source, /auth\.getUser\(\)/);
  assert.match(profile, /private, no-store/);
  assert.match(orders, /eq\('customer_id', user\.id\)/);
  assert.match(favorites, /eq\('customer_id', user\.id\)/);
  assert.match(rewards, /customer_redeem_loyalty_reward/);
});
test('Customer sign-in uses Supabase one-time email link rather than collecting passwords', () => {
  assert.match(signIn, /signInWithOtp/);
  assert.match(signIn, /emailRedirectTo/);
  assert.doesNotMatch(signIn, /type="password"/);
});
const callback = readFileSync(new URL('../src/app/auth/callback/route.ts', import.meta.url), 'utf8');
test('Magic-link callback exchanges the one-time code and restricts redirect destination', () => {
  assert.match(callback, /exchangeCodeForSession\(code\)/);
  assert.match(callback, /next\.startsWith\('\/customer'\)/);
  assert.match(signIn, /\/auth\/callback\?next=\/customer/);
});
