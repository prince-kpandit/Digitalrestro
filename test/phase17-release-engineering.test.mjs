import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');

test('release preflight fails closed without a reviewed npm lockfile', () => {
  const script = read('scripts/release-preflight.sh');
  assert.match(script, /package-lock\.json/);
  assert.match(script, /fail_check/);
  assert.match(script, /Node\\.js 22\\.x/);
  assert.match(script, /node_modules/);
});

test('release manifest excludes environment secrets and generated directories', () => {
  const script = read('scripts/release-manifest.sh');
  for (const token of ["! -path './node_modules/*'", "! -path './.next/*'", "! -name '.env*'", 'sha256sum']) {
    assert.ok(script.includes(token), `missing exclusion/check: ${token}`);
  }
});

test('release commands are exposed and release docs block unverified production', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['release:preflight'], 'bash scripts/release-preflight.sh');
  assert.equal(pkg.scripts['release:manifest'], 'bash scripts/release-manifest.sh');
  const docs = read('docs/PHASE_17_RELEASE_ENGINEERING.md');
  assert.match(docs, /not a live-service certification/i);
  assert.match(docs, /backup restore drill/i);
});
