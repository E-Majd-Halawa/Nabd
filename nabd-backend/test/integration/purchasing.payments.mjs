// Purchasing regression tests:
// - purchase date must be a real calendar date
// - receiving a purchase credits supply stock exactly once
// - payments persist cumulative `paid` on the purchase row (not just in the response)
// - overpayment is rejected
import { call, login, clinicToday } from '../helpers.mjs';

let passed = 0;
let failed = 0;
function check(label, cond, extra = '') {
  if (cond) {
    console.log('  PASS:', label);
    passed += 1;
  } else {
    console.log('  FAIL:', label, extra);
    failed += 1;
  }
}

const stamp = Date.now();
const adminToken = await login('admin', 'ChangeMe!123');

const supplier = await call('POST', '/api/suppliers', {
  token: adminToken,
  body: { name: `Purch Supplier ${stamp}` },
});
check('supplier created', supplier.status === 201, JSON.stringify(supplier.json));

const supply = await call('POST', '/api/supplies', {
  token: adminToken,
  body: { name: `Purch Supply ${stamp}`, minStock: 0, cost: 10 },
});
check('supply created', supply.status === 201, JSON.stringify(supply.json));
const supplyId = supply.json.id;

const badDate = await call('POST', '/api/purchases', {
  token: adminToken,
  body: { supplierId: supplier.json.id, date: '2026-13-40', lines: [{ supplyId, qty: 3, cost: 10 }] },
});
check('purchase with invalid date -> 400', badDate.status === 400, `got ${badDate.status}`);

const purchase = await call('POST', '/api/purchases', {
  token: adminToken,
  body: { supplierId: supplier.json.id, date: clinicToday(), lines: [{ supplyId, qty: 3, cost: 10 }] },
});
check('purchase created', purchase.status === 201, JSON.stringify(purchase.json));
check('purchase total is 30.00', purchase.json?.total === '30.00', JSON.stringify(purchase.json?.total));
const purchaseId = purchase.json.id;

const received = await call('POST', `/api/purchases/${purchaseId}/receive`, { token: adminToken });
check('purchase received', received.status === 200, JSON.stringify(received.json));

const suppliesAfter = await call('GET', '/api/supplies', { token: adminToken });
const receivedSupply = (suppliesAfter.json || []).find((s) => s.id === supplyId);
check('supply stock credited once', receivedSupply?.stock === 3, JSON.stringify(receivedSupply?.stock));

const partial = await call('POST', `/api/purchases/${purchaseId}/payments`, {
  token: adminToken,
  body: { amount: 12.5, method: 'cash' },
});
check('partial payment accepted', partial.status === 200, JSON.stringify(partial.json));

const listAfterPartial = await call('GET', '/api/purchases', { token: adminToken });
const persistedPartial = (listAfterPartial.json || []).find((p) => p.id === purchaseId);
check('purchase row persists paid=12.50', persistedPartial?.paid === '12.50', JSON.stringify(persistedPartial?.paid));

const overpay = await call('POST', `/api/purchases/${purchaseId}/payments`, {
  token: adminToken,
  body: { amount: 100 },
});
check('overpayment rejected -> 409', overpay.status === 409, `got ${overpay.status}`);

const rest = await call('POST', `/api/purchases/${purchaseId}/payments`, {
  token: adminToken,
  body: { amount: 17.5 },
});
check('remaining payment accepted', rest.status === 200, JSON.stringify(rest.json));

const listAfterFull = await call('GET', '/api/purchases', { token: adminToken });
const persistedFull = (listAfterFull.json || []).find((p) => p.id === purchaseId);
check('purchase row persists paid=30.00', persistedFull?.paid === '30.00', JSON.stringify(persistedFull?.paid));

const payments = await call('GET', `/api/purchases/${purchaseId}/payments`, { token: adminToken });
check('two payments listed', (payments.json || []).length === 2, JSON.stringify(payments.json));
check(
  'payment amounts sum to total',
  (payments.json || []).reduce((acc, p) => acc + Number(p.amount), 0) === 30,
  JSON.stringify(payments.json),
);

const payOnceMore = await call('POST', `/api/purchases/${purchaseId}/payments`, {
  token: adminToken,
  body: { amount: 1 },
});
check('payment after full settlement rejected -> 409', payOnceMore.status === 409, `got ${payOnceMore.status}`);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
