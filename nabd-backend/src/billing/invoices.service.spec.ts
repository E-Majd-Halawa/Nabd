import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeInvoiceTotals } from './invoices.service';

void test('computeInvoiceTotals: empty list -> 0.00', () => {
  assert.deepEqual(computeInvoiceTotals([]), { sum: '0.00', net: '0.00' });
});

void test('computeInvoiceTotals: sums line totals (0.1 + 0.2)', () => {
  const r = computeInvoiceTotals([{ total: 0.1 }, { total: 0.2 }]);
  assert.equal(r.sum, '0.30');
  assert.equal(r.net, '0.30');
});

void test('computeInvoiceTotals: qty * price (33.335 rounding)', () => {
  const r = computeInvoiceTotals([{ qty: 1, price: 33.335 }]);
  // 33.335 * 1 = 33.335 -> rounded to 2 decimals = 33.34 (Math.round)
  assert.equal(r.sum, '33.34');
});

void test('computeInvoiceTotals: mixed qty/price and total', () => {
  const r = computeInvoiceTotals([{ qty: 2, price: 1.5 }, { total: 3.335 }]);
  // 2*1.5 = 3.00 ; + 3.335 = 6.335 -> 6.34 (or 6.33 depending on float; Math.round(6.335*100)/100)
  assert.equal(r.sum, (Math.round(6.335 * 100) / 100).toFixed(2));
});

void test('computeInvoiceTotals: large list precision', () => {
  const lines = Array.from({ length: 100 }, () => ({ total: 0.01 }));
  const r = computeInvoiceTotals(lines);
  assert.equal(r.sum, '1.00');
});
