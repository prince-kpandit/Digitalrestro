import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0029_customer_phone_verification_realtime.sql', import.meta.url), 'utf8');
const disable = readFileSync(new URL('../supabase/migrations/0030_email_only_disable_phone_channels.sql', import.meta.url), 'utf8');
const page = readFileSync(new URL('../src/app/customer/page.tsx', import.meta.url), 'utf8');
const realtime = readFileSync(new URL('../src/app/customer/order-realtime.tsx', import.meta.url), 'utf8');
test('Phase 38 retains authenticated customer order realtime updates', () => {
  assert.match(page, /CustomerOrderRealtime customerId=\{user\.id\}/);
  assert.match(realtime, /postgres_changes/);
  assert.match(realtime, /filter: `customer_id=eq\.\$\{customerId\}`/);
  assert.match(migration, /alter publication supabase_realtime add table public\.orders/);
});
test('Paid phone channels are removed by the email-only follow-up migration', () => {
  assert.match(disable, /drop column if exists phone_verified_at/);
  assert.match(disable, /drop column if exists order_sms_notifications/);
  assert.match(disable, /drop column if exists order_whatsapp_notifications/);
  assert.equal(existsSync(new URL('../src/app/api/customer/phone-verification/route.ts', import.meta.url)), false);
});
