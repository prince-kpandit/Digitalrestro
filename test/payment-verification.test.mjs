import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isVerifiedKhaltiPayment, parseNprAmountToPaisa } from '../src/lib/payments/verification.mjs';

test('Khalti accepts only exact pidx, Completed status and exact positive paisa amount', () => {
  const good = { pidx: 'provider-123', status: 'Completed', total_amount: 12500 };
  assert.equal(isVerifiedKhaltiPayment(good, 'provider-123', 12500), true);
  assert.equal(isVerifiedKhaltiPayment({ ...good, pidx: 'other' }, 'provider-123', 12500), false);
  assert.equal(isVerifiedKhaltiPayment({ ...good, status: 'Pending' }, 'provider-123', 12500), false);
  assert.equal(isVerifiedKhaltiPayment({ ...good, total_amount: 12499 }, 'provider-123', 12500), false);
  assert.equal(isVerifiedKhaltiPayment({ ...good, total_amount: 1.25e3 }, 'provider-123', 12500), false);
  assert.equal(isVerifiedKhaltiPayment(good, 'provider-123', 0), false);
});

test('eSewa NPR parser accepts valid decimal/grouped values and returns paisa', () => {
  assert.equal(parseNprAmountToPaisa('125.50'), 12550);
  assert.equal(parseNprAmountToPaisa('1,25,000.00'), null, 'Indian-style grouping is not accepted');
  assert.equal(parseNprAmountToPaisa('125,000.25'), 12500025);
  assert.equal(parseNprAmountToPaisa(12.34), 1234);
});

test('eSewa NPR parser rejects malformed, ambiguous and unsafe values', () => {
  for (const value of ['1,25.00', '1,,000.00', '1e3', '10.999', '-1.00', '0', '  ', 'Infinity', '90071992547410.00', null, {}, true]) {
    assert.equal(parseNprAmountToPaisa(value), null, `expected rejection for ${String(value)}`);
  }
});

test('payment callback routes use shared strict verification helpers', async () => {
  const khalti = await readFile('src/app/api/payments/khalti/verify/route.ts', 'utf8');
  const esewa = await readFile('src/app/api/payments/esewa/verify/route.ts', 'utf8');
  assert.match(khalti, /isVerifiedKhaltiPayment\(verified, pidx, payment\.amount_paisa\)/);
  assert.match(esewa, /parseNprAmountToPaisa\(payload\.total_amount\)/);
  assert.match(esewa, /parseNprAmountToPaisa\(status\.total_amount\)/);
});
