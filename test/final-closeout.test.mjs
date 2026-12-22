import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('final validation command is exposed and does not deploy', () => {
  const pkg = JSON.parse(read('../package.json'));
  assert.equal(pkg.scripts['final:validate'], 'bash scripts/final-validation.sh');
  const script = read('../scripts/final-validation.sh');
  assert.match(script, /npm test/);
  assert.match(script, /npm run typecheck/);
  assert.match(script, /npm run build/);
  assert.doesNotMatch(script, /vercel deploy|supabase db push|npm run deploy/i);
});

test('close-out report distinguishes repository checks from external evidence', () => {
  const doc = read('../docs/FINAL_VALIDATION_AND_PHASES_21_30.md');
  for (const phase of ['21 —', '22 —', '23 —', '24 —', '25 —', '26 —', '27 —', '28 —', '29 —', '30 —']) {
    assert.ok(doc.includes(phase), `missing ${phase}`);
  }
  assert.match(doc, /NOT PRODUCTION APPROVED/);
  assert.match(doc, /package-lock\.json/);
  assert.match(doc, /Khalti and eSewa sandbox/);
});
