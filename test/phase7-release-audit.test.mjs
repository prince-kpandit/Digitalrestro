import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('lint script is wired to the checked-in Next.js ESLint configuration', async () => {
  const pkg = JSON.parse(await read('package.json'));
  const config = JSON.parse(await read('.eslintrc.json'));
  assert.match(pkg.scripts.lint, /eslint/);
  assert.ok(config.extends.includes('next/core-web-vitals'));
  assert.ok(config.extends.includes('next/typescript'));
});

test('CI runs lint, tests, typecheck and production build', async () => {
  const workflow = await read('.github/workflows/quality-gate.yml');
  for (const command of ['npm run lint', 'npm test', 'npm run typecheck', 'npm run build']) {
    assert.ok(workflow.includes(command), `CI missing ${command}`);
  }
});

test('release documentation explicitly blocks production without external validation', async () => {
  const docs = await read('docs/PHASE_7_RELEASE_AUDIT.md');
  assert.match(docs, /package-lock\.json/);
  assert.match(docs, /staging/i);
  assert.match(docs, /restore drill/i);
  assert.match(docs, /NOT APPROVED FOR PRODUCTION/);
});
