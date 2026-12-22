import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0028_customer_order_notifications.sql', import.meta.url), 'utf8');
const profileRoute = readFileSync(new URL('../src/app/api/customer/profile/route.ts', import.meta.url), 'utf8');
const customerPage = readFileSync(new URL('../src/app/customer/page.tsx', import.meta.url), 'utf8');
const preferences = readFileSync(new URL('../src/app/customer/marketing-preferences.tsx', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../src/app/api/cron/notifications/route.ts', import.meta.url), 'utf8');
const provider = readFileSync(new URL('../src/lib/notifications/providers.ts', import.meta.url), 'utf8');

test('Customer transactional email preference is separate and defaults off', () => {
  assert.match(migration, /order_email_notifications boolean not null default false/);
  assert.match(migration, /separate from marketing_opt_in/);
  assert.match(profileRoute, /orderEmailNotifications/);
  assert.match(customerPage, /initialOrderEmail/);
  assert.match(preferences, /transactional updates/);
});
test('Order status outbox includes customer identity but no contact PII', () => {
  assert.match(migration, /'customer_id',new\.customer_id/);
  assert.doesNotMatch(migration, /jsonb_build_object\([^;]*(email|phone)/i);
});
test('Customer order email requires explicit preference and verified auth email', () => {
  assert.match(worker, /profile\?\.order_email_notifications === true/);
  assert.match(worker, /authData\.user\.email_confirmed_at/);
  assert.match(worker, /recipientKind: 'customer'/);
});
test('Marketing campaigns require their own consent and do not inherit transactional preference', () => {
  assert.match(worker, /profile\?\.marketing_opt_in === true/);
  assert.match(worker, /job\.event_type === 'marketing_campaign'/);
});
test('Delivery audit is tenant scoped and excludes recipient addresses and message bodies', () => {
  assert.match(migration, /notification_delivery_attempts/);
  assert.match(migration, /recipient_kind text not null/);
  assert.match(migration, /managers read tenant notification delivery attempts/);
  assert.doesNotMatch(migration, /recipient_email|recipient_phone|message_body/);
});
test('Worker uses authenticated cron, provider integrations, and records per-target outcomes', () => {
  assert.match(worker, /timingSafeEqual/);
  assert.match(worker, /sendNotification\(t\.channel/);
  assert.match(worker, /Promise\.allSettled/);
  assert.match(worker, /notification_delivery_attempts/);
  assert.match(provider, /api\.resend\.com\/emails/);
  assert.doesNotMatch(provider, /TWILIO_/);
  assert.match(provider, /Only email notifications are enabled/);
});

test('Owner and manager delivery-history endpoint is tenant-scoped and omits recipient PII', () => {
  const route = readFileSync(new URL('../src/app/api/manager/notifications/deliveries/route.ts', import.meta.url), 'utf8');
  assert.match(route, /requireMembership\(\)/);
  assert.match(route, /\['owner', 'manager'\]/);
  assert.match(route, /\.eq\('restaurant_id', membership\.restaurant_id\)/);
  assert.match(route, /recipient_kind,status,error_code,attempted_at/);
  assert.doesNotMatch(route, /email|phone|message_body/i);
});
