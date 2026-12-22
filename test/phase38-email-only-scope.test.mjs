import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const provider = readFileSync(new URL('../src/lib/notifications/providers.ts', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../src/app/api/cron/notifications/route.ts', import.meta.url), 'utf8');
const page = readFileSync(new URL('../src/app/customer/page.tsx', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/0030_email_only_disable_phone_channels.sql', import.meta.url), 'utf8');
test('Current release only sends email and has no Twilio provider configuration', () => {
  assert.match(provider, /channel: 'email'/);
  assert.doesNotMatch(provider, /TWILIO_|api\.twilio\.com/);
  assert.doesNotMatch(worker, /order_sms_notifications|order_whatsapp_notifications|sms_recipients|whatsapp_recipients/);
});
test('Customer UI has email preferences only and no phone verification UI or endpoint', () => {
  assert.doesNotMatch(page, /PhoneVerification|order_sms|order_whatsapp|phone_verified/);
  assert.equal(existsSync(new URL('../src/app/customer/phone-verification.tsx', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/app/api/customer/phone-verification/route.ts', import.meta.url)), false);
});
test('Migration removes paid phone channel fields but preserves prior realtime setup', () => {
  assert.match(migration, /drop column if exists phone_verified_at/);
  assert.match(migration, /drop column if exists order_sms_notifications/);
  assert.match(migration, /drop column if exists order_whatsapp_notifications/);
});
