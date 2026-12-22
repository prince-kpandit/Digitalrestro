import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const reservationRoute = readFileSync('src/app/api/public/reservations/route.ts', 'utf8');
const kitchenUi = readFileSync('src/app/kitchen/ui.tsx', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const workflow = readFileSync('.github/workflows/phase51-validation.yml', 'utf8');

test('reservation error copy is valid TypeScript string syntax', () => {
  assert.ok(reservationRoute.includes("Choose an available time during the restaurant's opening hours"));
  assert.doesNotMatch(reservationRoute, /restaurant's opening hours[^\\n]*\\'/);
});

test('kitchen payment badge uses a real JSX template expression', () => {
  assert.ok(kitchenUi.includes("className={`rounded-full px-2 py-1 ${o.payment_state"));
  assert.doesNotMatch(kitchenUi, /className=\{\\`/);
});

test('Node and npm toolchain ranges are declared', () => {
  assert.equal(pkg.packageManager, 'npm@10.9.2');
  assert.equal(pkg.engines.node, '>=22 <23');
  assert.equal(pkg.engines.npm, '>=10 <11');
});

test('CI uses the committed npm lockfile for reproducible installs', () => {
  assert.ok(workflow.includes('npm install --package-lock-only --no-audit --no-fund'));
  assert.ok(workflow.includes('npm ci --no-audit --no-fund'));
  assert.match(workflow, /Commit regenerated lockfile/);
});
