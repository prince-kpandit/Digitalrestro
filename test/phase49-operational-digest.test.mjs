import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/0041_operational_digest_monitoring.sql', 'utf8');
const worker = readFileSync('src/app/api/cron/notifications/route.ts', 'utf8');

test('daily digest is service-role only and tenant/date scoped', () => {
  assert.match(migration, /get_daily_operational_digest\(\s*p_restaurant_id uuid,\s*p_report_date date/s);
  assert.match(migration, /coalesce\(auth\.role\(\),'\'\)\s*<>\s*'service_role'/);
  assert.match(migration, /restaurant_id=p_restaurant_id/);
  assert.match(migration, /created_at>=v_start and created_at<v_end/);
  assert.match(migration, /revoke all on function public\.get_daily_operational_digest.*authenticated/s);
});

test('daily digest reports paid revenue separately from cash and counter', () => {
  assert.match(migration, /payment_state='paid'/);
  assert.match(migration, /payment_method='cash'/);
  assert.match(migration, /payment_method='counter'/);
  assert.match(worker, /get_daily_operational_digest/);
  assert.match(worker, /Only staff-confirmed payments are included in revenue/);
});

test('notification worker remains email-only and requires cron authorization', () => {
  assert.match(worker, /function authorized\(request: Request\)/);
  assert.match(worker, /if \(!authorized\(request\)\)/);
  assert.match(worker, /sendNotification\(t\.channel/);
  assert.doesNotMatch(worker, /sendNotification\(['"](sms|whatsapp)['"]/);
});

test('migration sequence ends at 0041 without gaps', () => {
  const files = readdirSync('supabase/migrations').filter(x => /^\d{4}_.*\.sql$/.test(x)).sort();
  assert.equal(files.length, 41);
  assert.deepEqual(files.map(f => Number(f.slice(0, 4))), Array.from({ length: 41 }, (_, i) => i + 1));
});
