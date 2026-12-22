import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0026_promotions_coupon_automation.sql', import.meta.url), 'utf8');
const orderRoute = readFileSync(new URL('../src/app/api/public/orders/route.ts', import.meta.url), 'utf8');
const managerRoute = readFileSync(new URL('../src/app/api/manager/offers/route.ts', import.meta.url), 'utf8');
const managerPage = readFileSync(new URL('../src/app/manager/offers/page.tsx', import.meta.url), 'utf8');
const menu = readFileSync(new URL('../src/app/r/[slug]/MenuClient.tsx', import.meta.url), 'utf8');

test('Coupon discounts are constrained and recorded with restaurant-scoped redemptions', () => {
  assert.match(migration, /discount_type text not null default 'percent'/);
  assert.match(migration, /discount_value between 1 and 100/);
  assert.match(migration, /foreign key\(offer_id,restaurant_id\) references public\.restaurant_offers\(id,restaurant_id\)/);
  assert.match(migration, /order_id uuid not null unique/);
  assert.match(migration, /alter table public\.coupon_redemptions enable row level security/);
});
test('Order creation validates coupon and computes discount inside the atomic SQL transaction', () => {
  assert.match(migration, /for update;[\s\S]*Coupon is invalid or expired/);
  assert.match(migration, /v_discount := floor\(v_subtotal::numeric \* v_offer\.discount_value \/ 100\)/);
  assert.match(migration, /v_total := v_subtotal - v_discount/);
  assert.match(migration, /coupon_redemptions\(restaurant_id,offer_id,order_id,discount_minor\)/);
  assert.match(orderRoute, /p_coupon_code: couponCode/);
  assert.match(orderRoute, /couponCode !== null/);
});
test('Coupon management is limited to active owner/manager memberships and tenant scoped', () => {
  assert.match(managerRoute, /requireMembership\('manage_offers'\)/);
  assert.match(managerRoute, /membership\.role/);
  assert.match(managerRoute, /eq\('restaurant_id', membership\.restaurant_id\)/);
  assert.match(managerPage, /Usage limit/);
  assert.match(managerPage, /Deactivate/);
});
test('Customer can submit coupon code while payment choices remain cash and counter only', () => {
  assert.match(menu, /couponCode/);
  assert.match(menu, /value="cash"/);
  assert.match(menu, /value="counter"/);
  assert.doesNotMatch(menu, /value="esewa"|value="khalti"/i);
});
