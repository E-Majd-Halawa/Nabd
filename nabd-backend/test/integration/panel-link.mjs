// Panel-link batches D2-D4: finance ledger, inventory, clinical panel lists,
// booking consent/lookup/cancel, per-doctor schedule, permission negatives.
import { call, login, nextWorkday } from '../helpers.mjs';

const reception = await login('reception', 'Reception#123');
const doctor = await login('doctor', 'Demo#12345');
const pharmacist = await login('pharmacist', 'Pharmacist#123');
const lab = await login('lab', 'Lab#123');
const purchasing = await login('purchasing', 'Purchasing#123');
const admin = await login('admin', 'ChangeMe!123');

let passed = 0;
let failed = 0;
function check(label, cond, extra = '') {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label, extra); failed += 1; }
}
const stamp = Date.now();
const date = nextWorkday(15);

// --- finance: invoice panel shape + partial PATCH + pay/refund totals ---
const pat = await call('POST', '/api/patients', { token: reception, body: { name: `Panel Link ${stamp}`, mobile: '0599' + String(stamp).slice(-6) } });
check('patient create', pat.status < 300, JSON.stringify(pat.json));
const patientId = pat.json.id;
const doctors = (await call('GET', '/api/catalog/doctors', { token: admin })).json;
const doc1 = doctors[0];

const inv = await call('POST', '/api/invoices', {
  token: reception,
  body: {
    patient: patientId, doctor: doc1.id, clinic: doc1.clinicId, type: 'نقد', situation: 'مفتوحة',
    items: [{ name: 'كشف', price: 100, qty: 1 }, { name: 'فحص', price: 50.25, qty: 2 }],
    discount: 0.5,
  },
});
check('invoice create panel shape sum=200.5', inv.status < 300 && Number(inv.json.sum) === 200.5, JSON.stringify(inv.json));
const invId = inv.json.id;

const patched = await call('PATCH', `/api/invoices/${invId}`, {
  token: reception,
  body: { visit: null, doctor: doc1.id, clinic: doc1.clinicId, pre: false, auto: true },
});
check(
  'invoice PATCH {visit,doctor,clinic,pre,auto} preserves patient/items',
  patched.status === 200 && patched.json.patientId === patientId && patched.json.items.length === 2 && patched.json.isAuto === true,
  JSON.stringify(patched.json),
);

const pay = await call('POST', '/api/payments', { token: reception, body: { invoice: invId, patient: patientId, amount: 150, method: 'نقد' } });
check('payment create', pay.status < 300, JSON.stringify(pay.json));
const over = await call('POST', '/api/payments', { token: reception, body: { invoice: invId, amount: 999, method: 'نقد' } });
check('overpayment -> 409', over.status === 409);

const refundValue = await call('POST', '/api/refunds', {
  token: reception,
  body: { invoice: invId, patient: patientId, amount: 0, value: 100.5, lines: [{ name: 'فحص', qty: 2, price: 50.25 }], method: 'نقد', reason: 'إلغاء فحص' },
});
check('refund value create', refundValue.status < 300, JSON.stringify(refundValue.json));
const refundCash = await call('POST', '/api/refunds', {
  token: reception,
  body: { invoice: invId, amount: 50.5, value: 0, lines: [], method: 'نقد', reason: 'رد فائض' },
});
check('refund cash create', refundCash.status < 300, JSON.stringify(refundCash.json));

const invList = (await call('GET', '/api/invoices', { token: reception })).json;
const invNow = invList.find((i) => i.id === invId);
check(
  'invoice totals paid=99.5 returned=100.5 remaining=0',
  Number(invNow.paid) === 99.5 && Number(invNow.returned) === 100.5 && Number(invNow.remaining) === 0,
  JSON.stringify(invNow),
);

const exp = await call('POST', '/api/expenses', { token: reception, body: { category: 'أخرى', desc: `panel-link ${stamp}`, amount: 20, method: 'نقد' } });
check('expense create', exp.status < 300);
const expVoid = await call('DELETE', `/api/expenses/${exp.json.id}`, { token: reception });
check('expense delete = void', expVoid.status === 200 && expVoid.json.isVoid === true);

// cash close recomputed from open rows (other suites may leave open cash)
const [pays, refunds, expenses] = await Promise.all([
  call('GET', '/api/payments', { token: reception }).then((r) => r.json),
  call('GET', '/api/refunds', { token: reception }).then((r) => r.json),
  call('GET', '/api/expenses', { token: reception }).then((r) => r.json),
]);
const openCash = (rows, amountKey = 'amount') =>
  rows.filter((r) => !r.closeId && !r.isVoid && r.method === 'نقد').reduce((a, r) => a + Number(r[amountKey]), 0);
const expected = Math.round((openCash(pays) - openCash(refunds) - openCash(expenses)) * 100) / 100;
const close = await call('POST', '/api/cash-closes', { token: reception, body: { opening: 0, counted: expected, deposit: 0, note: 'panel-link test' } });
check('cash close server-recomputed', close.status < 300 && Number(close.json.expected) === expected, JSON.stringify(close.json) + ' expected=' + expected);
const voidClosed = await call('PATCH', `/api/payments/${pay.json.id}`, { token: reception, body: { void: true } });
check('void closed payment -> 409', voidClosed.status === 409);

// --- inventory ---
const med = await call('POST', '/api/medicines', {
  token: pharmacist,
  body: { name: `دواء panel ${stamp}`, generic: 'مادة', form: 'أقراص', strength: '500mg', barcode: 'PL-' + stamp, min: 5, price: 12.5, active: true },
});
check('medicine create panel shape', med.status < 300, JSON.stringify(med.json));
const batch = await call('POST', '/api/medbatches', { token: pharmacist, body: { med: med.json.id, lot: 'PL1', expiry: '2028-01-01', qty: 40 } });
check('medbatch receive', batch.status < 300, JSON.stringify(batch.json));
const meds = (await call('GET', '/api/medicines?limit=200', { token: pharmacist })).json.items;
check('medicine qty from batches = 40', meds.find((m) => m.id === med.json.id)?.qty === 40);
const batches = (await call('GET', '/api/medbatches', { token: pharmacist })).json;
const batchRow = batches.find((b) => b.medicineId === med.json.id);
const writeoff = await call('PATCH', `/api/medbatches/${batchRow.id}`, { token: pharmacist, body: { qty: 35 } });
check('medbatch writeoff to 35', writeoff.status === 200 && writeoff.json.qty === 35);
const stocklog = (await call('GET', '/api/stocklog', { token: pharmacist })).json;
check('stocklog has movements', stocklog.filter((r) => r.medicine_id === med.json.id).length >= 2);

const sup = await call('POST', '/api/suppliers', { token: purchasing, body: { name: `مورّد panel ${stamp}`, phone: '0599', active: true } });
check('supplier create', sup.status < 300);
const supply = await call('POST', '/api/supplies', {
  token: purchasing,
  body: { name: `مستهلك panel ${stamp}`, category: 'مستهلكات', unit: 'علبة', qty: 3, min: 2, cost: 8, supplier: sup.json.id, active: true },
});
check('supply opening qty', supply.status < 300 && supply.json.stock === 3, JSON.stringify(supply.json));
const pur = await call('POST', '/api/purchases', {
  token: purchasing,
  body: { supplier: sup.json.id, date, invoiceNo: 'PL-' + stamp, lines: [{ item: supply.json.id, qty: 10, cost: 7.5 }] },
});
check('purchase create panel shape', pur.status < 300, JSON.stringify(pur.json));
const purPay = await call('POST', `/api/purchases/${pur.json.id}/payments`, { token: purchasing, body: { amount: 75 } });
check('purchase pay before receive', purPay.status === 200);
const purRecv = await call('POST', `/api/purchases/${pur.json.id}/receive`, { token: purchasing, body: {} });
check('purchase receive', purRecv.status === 200 && purRecv.json.status === 'received');
const suppliesNow = (await call('GET', '/api/supplies', { token: purchasing })).json;
const supNow = suppliesNow.find((s) => s.id === supply.json.id);
check('supply stock 13 cost 7.5 after receive', supNow.stock === 13 && Number(supNow.cost) === 7.5, JSON.stringify(supNow));

// --- permission negatives (six-role matrix spot checks) ---
for (const [label, method, path, token, body] of [
  ['doctor cannot read payments', 'GET', '/api/payments', doctor],
  ['lab cannot create expense', 'POST', '/api/expenses', lab, { category: 'أخرى', desc: 'x', amount: 1, method: 'نقد' }],
  ['purchasing cannot read invoices', 'GET', '/api/invoices', purchasing],
  ['reception cannot create medicine', 'POST', '/api/medicines', reception, { name: 'x' }],
  ['doctor cannot write supplies', 'POST', '/api/supplies', doctor, { name: 'x' }],
  ['pharmacist cannot cash-close', 'POST', '/api/cash-closes', pharmacist, { opening: 0, counted: 0 }],
  ['lab cannot read refunds', 'GET', '/api/refunds', lab],
  ['purchasing cannot read stocklog', 'GET', '/api/stocklog', purchasing],
]) {
  const r = await call(method, path, { token, body });
  check(label + ' -> 403', r.status === 403, 'status=' + r.status);
}

// --- doctor tasks / notifications / waitlist (D3) ---
const task = await call('POST', '/api/me/tasks', { token: doctor, body: { title: `مهمة ${stamp}`, due: date, priority: 'مهم', patient: patientId } });
check('doctor task create (real table)', task.status < 300, JSON.stringify(task.json));
const taskDone = await call('PATCH', `/api/me/tasks/${task.json.id}`, { token: doctor, body: { done: true } });
check('doctor task done', taskDone.status === 200 && taskDone.json.done === true);

const notif = await call('POST', '/api/notifications', { token: reception, body: { to: 'pharmacist', type: 'rx', text: `إشعار ${stamp}`, link: 'rx.html' } });
check('panel notification create', notif.status < 300, JSON.stringify(notif.json));
const notifs = (await call('GET', '/api/notifications?limit=50', { token: pharmacist })).json.items;
check('notification visible to role', notifs.some((n) => n.id === notif.json.id));

const wl = await call('POST', '/api/waitlist', { token: reception, body: { patient: patientId, doctor: doc1.id, from: date, to: date, urgent: true } });
check('waitlist panel shape', wl.status < 300, JSON.stringify(wl.json));

// --- booking consent / lookup / cancel / slots / schedule (D4) ---
const phone = '0598' + String(stamp).slice(-6);
const noConsent = await call('POST', '/api/public/book', { body: { name: `No Consent ${stamp}`, phone, doctorId: doc1.id, date, time: '10:00' } });
check('booking without consent -> 422 consent', noConsent.status === 422 && noConsent.json?.error === 'consent', JSON.stringify(noConsent.json));

const slots = await call('GET', `/api/public/slots?doctorId=${doc1.id}&date=${date}`);
check('public slots list', slots.status === 200 && Array.isArray(slots.json.free) && slots.json.free.length > 0, JSON.stringify(slots.json));
const slot = slots.json.free[0];
const booked = await call('POST', '/api/public/book', { body: { name: `Lookup ${stamp}`, phone, doctorId: doc1.id, date, time: slot, consent: true } });
check('booking with consent', booked.status < 300 && booked.json.ok === true, JSON.stringify(booked.json));
const ref = String(booked.json.bookingRef || booked.json.ref);

const lookupWrong = await call('POST', '/api/public/booking/lookup', { body: { ref, mobile: '0597000000' } });
check('lookup wrong phone -> 404 (no leak)', lookupWrong.status === 404);
const lookup = await call('POST', '/api/public/booking/lookup', { body: { ref, mobile: phone } });
check('lookup ref+phone', lookup.status === 200 && lookup.json.cancellable === true, JSON.stringify(lookup.json));
const cancelled = await call('POST', '/api/public/booking/cancel', { body: { ref, mobile: phone } });
check('cancel own booking', cancelled.status === 200 && cancelled.json.status === 'ملغي' && cancelled.json.active === false, JSON.stringify(cancelled.json));
const cancelAgain = await call('POST', '/api/public/booking/cancel', { body: { ref, mobile: phone } });
check('cancel again -> 409', cancelAgain.status === 409);

// per-doctor schedule: restrict a fresh doctor to Mondays 10-12, 60-min slots
const schedDoc = await call('POST', '/api/catalog/doctors', {
  token: admin,
  body: { name: `طبيب جدول ${stamp}`, clinicId: doc1.clinicId, specialtyId: doc1.specialtyId, active: true, schedule: { days: [1], open: 10, close: 12, slotMinutes: 60 } },
});
check('doctor with schedule create', schedDoc.status < 300, JSON.stringify(schedDoc.json));
if (schedDoc.status < 300) {
  // find next Monday and next Tuesday
  const findWeekday = (wd) => {
    const d = new Date(date + 'T12:00:00Z');
    while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const monday = findWeekday(1);
  const tuesday = findWeekday(2);
  const monSlots = await call('GET', `/api/public/slots?doctorId=${schedDoc.json.id}&date=${monday}`);
  check('schedule Monday slots 10:00,11:00', JSON.stringify(monSlots.json.free) === JSON.stringify(['10:00', '11:00']), JSON.stringify(monSlots.json));
  const tueSlots = await call('GET', `/api/public/slots?doctorId=${schedDoc.json.id}&date=${tuesday}`);
  check('schedule Tuesday closed', tueSlots.json.free.length === 0, JSON.stringify(tueSlots.json));
  const offSchedule = await call('POST', '/api/public/book', {
    body: { name: `Off Schedule ${stamp}`, phone: '0597' + String(stamp).slice(-6), doctorId: schedDoc.json.id, date: tuesday, time: '10:00', consent: true },
  });
  check('booking off-schedule -> 409 noslot', offSchedule.status === 409, JSON.stringify(offSchedule.json));
}

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
