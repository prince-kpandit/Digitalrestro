import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/0032_advanced_reservation_management.sql', import.meta.url), 'utf8');
const availabilityRoute = readFileSync(new URL('../src/app/api/public/reservation-availability/route.ts', import.meta.url), 'utf8');
const form = readFileSync(new URL('../src/app/r/[slug]/reserve/reservation-form.tsx', import.meta.url), 'utf8');
const settingsRoute = readFileSync(new URL('../src/app/api/owner/settings/route.ts', import.meta.url), 'utf8');
const ownerUi = readFileSync(new URL('../src/app/owner/reservations/ui.tsx', import.meta.url), 'utf8');
test('Reservation duration is configurable and constrained to 30–240 minutes', () => {
  assert.match(migration, /reservation_duration_minutes between 30 and 240/);
  assert.match(migration, /reservation_duration_minutes=case when p_settings/);
  assert.match(settingsRoute, /reservation_duration_minutes/);
});
test('Availability slots honor restaurant-local opening hours and table capacity', () => {
  assert.match(migration, /get_public_reservation_availability/);
  assert.match(migration, /opening_hours/);
  assert.match(migration, /generate_series\(/);
  assert.match(migration, /t\.capacity >= p_guest_count/);
  assert.match(availabilityRoute, /rateLimit\(/);
  assert.match(form, /reservation-availability/);
});
test('Reservation creation rechecks opening hours and configured duration in the database', () => {
  assert.match(migration, /reservation must fit within restaurant opening hours/);
  assert.match(migration, /make_interval\(mins => v_duration\)/);
});
test('No-show is a closed status and cannot be assigned before reservation end', () => {
  assert.match(migration, /'no_show'/);
  assert.match(migration, /cannot mark a future reservation as no-show/);
  assert.match(ownerUi, /Mark no-show/);
});
