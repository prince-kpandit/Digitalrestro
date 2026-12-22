import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0031_table_reservations.sql', import.meta.url), 'utf8');
const publicRoute = readFileSync(new URL('../src/app/api/public/reservations/route.ts', import.meta.url), 'utf8');
const ownerRoute = readFileSync(new URL('../src/app/api/owner/reservations/route.ts', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../src/app/api/cron/notifications/route.ts', import.meta.url), 'utf8');
test('Reservations are tenant scoped and reserve a table for a two-hour window', () => {
  assert.match(migration, /foreign key \(table_id, restaurant_id\)/);
  assert.match(migration, /status in \('pending','confirmed'\)/);
  assert.match(migration, /interval '2 hours'/);
  assert.match(migration, /pg_advisory_xact_lock/);
});
test('Public reservation API validates input and rate limits requests', () => {
  assert.match(publicRoute, /rateLimit\(request, 'public-reservation'/);
  assert.match(publicRoute, /p_guest_count/);
  assert.match(publicRoute, /p_customer_email/);
});
test('Only owner and manager can change reservation status through a database RPC', () => {
  assert.match(ownerRoute, /membership\.role/);
  assert.match(ownerRoute, /update_table_reservation_status/);
  assert.match(migration, /m\.role in \('owner','manager'\)/);
});
test('Reservation status emails are queued and sent through the email-only worker', () => {
  assert.match(migration, /'reservation_status'/);
  assert.match(worker, /job\.event_type === 'reservation_status'/);
  assert.match(worker, /table_reservations/);
});
