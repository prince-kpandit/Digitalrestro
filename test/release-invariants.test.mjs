import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('rate limiter trusts only an explicitly selected proxy header and fails closed in production', async () => {
  const source = await read('src/lib/security/rate-limit.ts');
  assert.match(source, /RATE_LIMIT_IP_HEADER/);
  assert.match(source, /allowedHeaders\.has\(configuredHeader\)/);
  assert.match(source, /NODE_ENV === 'production'.*unavailable: true/s);
  assert.match(source, /redisUrl\.protocol !== 'https:'/);
});

test('public QR and payment routes use shared rate limiting', async () => {
  const paths = [
    'src/app/api/public/menu/route.ts',
    'src/app/api/public/orders/route.ts',
    'src/app/api/public/orders/status/route.ts',
    'src/app/api/public/offers/route.ts',
    'src/app/api/public/reviews/route.ts',
    'src/app/api/payments/khalti/initiate/route.ts',
    'src/app/api/payments/khalti/verify/route.ts',
    'src/app/api/payments/esewa/initiate/route.ts',
    'src/app/api/payments/esewa/verify/route.ts',
  ];
  for (const path of paths) assert.match(await read(path), /rateLimit\(/, `${path} missing rate limiter`);
});

test('payment settlement remains service-role-only and replay protected', async () => {
  const sql = await read('supabase/migrations/0010_production_security_hardening.sql');
  assert.match(sql, /create unique index if not exists payments_provider_transaction_uidx/);
  assert.match(sql, /auth\.role\(\).*service_role/s);
  assert.match(sql, /grant execute on function public\.settle_verified_payment[\s\S]*to service_role/);
});

test('performance migration indexes provider lookups and tenant-scoped operational queries', async () => {
  const sql = await read('supabase/migrations/0011_performance_indexes.sql');
  for (const name of ['payments_provider_reference_lookup_idx', 'payments_tenant_state_created_idx', 'orders_kitchen_active_queue_idx', 'expenses_tenant_date_category_idx']) {
    assert.ok(sql.includes(name), `missing index ${name}`);
  }
});

test('service-role credentials are not configured as public environment variables', async () => {
  const admin = await read('src/lib/supabase/admin.ts');
  assert.match(admin, /import 'server-only'/);
  assert.match(admin, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(admin, /NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY/);
});

test('active database migrations are contiguous and legacy migrations are not active', async () => {
  const { readdir } = await import('node:fs/promises');
  const files = (await readdir(new URL('../supabase/migrations/', import.meta.url)))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
  assert.equal(files.length, 41, 'expected active migrations 0001 through 0041');
  files.forEach((name, index) => assert.ok(name.startsWith(String(index + 1).padStart(4, '0') + '_'), `unexpected migration order: ${name}`));
  const legacy = await readdir(new URL('../supabase/legacy_migrations_unapplied/', import.meta.url));
  assert.ok(legacy.every((name) => name.endsWith('_legacy.sql')), 'legacy migrations must remain clearly segregated');
});

test('payment callbacks independently verify provider status before settlement', async () => {
  const khalti = await read('src/app/api/payments/khalti/verify/route.ts');
  const esewa = await read('src/app/api/payments/esewa/verify/route.ts');
  assert.match(khalti, /lookupKhalti\(pidx\)/);
  assert.match(khalti, /isVerifiedKhaltiPayment\(verified, pidx, payment\.amount_paisa\)/);
  assert.match(esewa, /safeSignatureMatch\(expected, payload\.signature\)/);
  assert.match(esewa, /ESEWA_STATUS_URL/);
  assert.match(esewa, /status\.status !== 'COMPLETE'/);
  assert.match(esewa, /totalPaisa !== payment\.amount_paisa/);
});
