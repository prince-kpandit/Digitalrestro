import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const nextConfig = readFileSync('next.config.ts', 'utf8');
const middleware = readFileSync('middleware.ts', 'utf8');
const checklist = readFileSync('docs/PHASE_50_PRODUCTION_HARDENING.md', 'utf8');
const workflow = readFileSync('.github/workflows/phase51-validation.yml', 'utf8');

test('security headers have one canonical HSTS policy and no preload/subdomain assumption', () => {
  assert.match(nextConfig, /X-Permitted-Cross-Domain-Policies/);
  assert.match(nextConfig, /max-age=31536000/);
  assert.doesNotMatch(nextConfig, /includeSubDomains|preload/);
  assert.doesNotMatch(middleware, /Strict-Transport-Security/);
});

test('API responses are configured not to be stored by shared or browser caches', () => {
  assert.match(nextConfig, /source: '\/api\/:path\*'/);
  assert.match(nextConfig, /Cache-Control', value: 'no-store, max-age=0'/);
  assert.match(nextConfig, /Pragma', value: 'no-cache'/);
});

test('production checklist clearly separates repository evidence from external acceptance', () => {
  assert.match(checklist, /staging Supabase project/);
  assert.match(checklist, /restore drill/);
  assert.match(checklist, /peak-load/);
  assert.match(checklist, /not production approved/);
});

test('CI lockfile bootstrap is narrowly scoped and exercises production build', () => {
  assert.match(workflow, /permissions:\s*contents: write/);
  assert.match(workflow, /Commit regenerated lockfile/);
  assert.match(workflow, /npm run typecheck/);
  assert.match(workflow, /npm run build/);
});

test('active migrations remain contiguous and no phase 50 schema migration is needed', () => {
  const files = readdirSync('supabase/migrations').filter(x => /^\d{4}_.*\.sql$/.test(x)).sort();
  assert.equal(files.length, 41);
  assert.deepEqual(files.map(f => Number(f.slice(0, 4))), Array.from({ length: 41 }, (_, i) => i + 1));
});
