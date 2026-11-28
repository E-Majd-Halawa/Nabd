import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) {
    console.log('  PASS:', label);
    passed += 1;
  } else {
    console.log('  FAIL:', label);
    failed += 1;
  }
}

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

const stamp = Date.now();
const hash = bcrypt.hashSync('Role#1234', 10);

// Role users: pharmacist, lab, purchasing + a second doctor (foreign-doctor scoping).
for (const [uname, role] of [
  ['rx_pharm', 'pharmacist'],
  ['rx_lab', 'lab'],
  ['rx_purchasing', 'purchasing'],
]) {
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active)
     VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [uname, hash, role],
  );
}
const pharmToken = await login('rx_pharm', 'Role#1234');
const labToken = await login('rx_lab', 'Role#1234');
const purchasingToken = await login('rx_purchasing', 'Role#1234');

const doc2 = await dbQuery(`INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, NULL) RETURNING id`, [
  `Dr Other ${stamp}`,
]);
const doctor2Id = doc2.rows[0].id;
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id)
   VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`,
  ['rx_doctor2', hash, doctor2Id],
);
const doctor2Token = await login('rx_doctor2', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(14);

async function createPatient(name, allergies = '') {
  const res = await call('POST', '/api/patients', {
    token: receptionToken,
    body: {
      name: `${name}-${stamp}`,
      phone: `050${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`,
      birth: '1990-05-05',
      allergies,
    },
  });
  return res;
}

async function startVisit(patientId, doctor = doctorId, time = '10:00') {
  const appt = await call('POST', '/api/appointments', {
    token: receptionToken,
    body: { doctorId: doctor, patientId, date: DATE, time },
  });
  if (appt.status !== 201) throw new Error(`appointment failed: ${appt.status} ${JSON.stringify(appt.json)}`);
  const visit = await call('POST', `/api/visits/start/${appt.json.id}`, { token: doctorToken });
  if (visit.status !== 201) throw new Error(`visit failed: ${visit.status} ${JSON.stringify(visit.json)}`);
  return visit.json;
}

async function createMedicine(name, extra = {}) {
  const res = await call('POST', '/api/medicines', {
    token: pharmToken,
    body: { name: `${name}-${stamp}`, strength: '500mg', form: 'tablet', price: 3.5, minStock: 0, ...extra },
  });
  if (res.status !== 201) throw new Error(`medicine failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json;
}

async function receiveBatch(medicineId, qty = 100, expiry = '2030-01-01') {
  const res = await call('POST', `/api/medicines/${medicineId}/batches`, {
    token: pharmToken,
    body: { lot: `L-${stamp}-${medicineId}`, expiry, qty },
  });
  if (res.status !== 201) throw new Error(`batch failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json;
}

// ---------------------------------------------------------------- fixtures
const patient = await createPatient('Rx Patient', 'penicillin, latex');
const patientId = patient.json.id;
check('patient created', patient.status === 201 && !!patientId);

const visit = await startVisit(patientId);
const visitId = visit.id;
const visitRow = await dbQuery(`SELECT status FROM visits WHERE id = $1`, [visitId]);
check('visit started (running)', visitRow.rows[0]?.status === 'جارٍ');

const medA = await createMedicine('Alpha');
const medB = await createMedicine('Bravo');
await receiveBatch(medA.id);
await receiveBatch(medB.id);

// ---------------------------------------------------------------- happy path
const rx = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medA.id, units: 2, freq: 3, days: 5, note: 'بعد الأكل' }] },
});
check('create rx -> 201', rx.status === 201);
check('rx status جديدة', rx.json?.status === 'جديدة');
check('rx linked to visit/patient/doctor', rx.json?.visitId === visitId && rx.json?.patientId === patientId && rx.json?.doctorId === doctorId);
check('qty = units x freq x days', rx.json?.items?.[0]?.qty === 2 * 3 * 5);
check('units/freq/days stored', rx.json?.items?.[0]?.units === 2 && rx.json?.items?.[0]?.freq === 3 && rx.json?.items?.[0]?.days === 5);
check('medicine snapshot name/strength/form/price', rx.json?.items?.[0]?.name === medA.name && rx.json?.items?.[0]?.strength === '500mg' && rx.json?.items?.[0]?.form === 'tablet' && rx.json?.items?.[0]?.price === '3.50');
check('item starts undispensed', rx.json?.items?.[0]?.dispensed === 0 && Array.isArray(rx.json?.items?.[0]?.batches));

const notif = await dbQuery(`SELECT type, target_role, payload FROM notifications WHERE type = 'rx_new' ORDER BY id DESC LIMIT 1`);
check('rx_new notification for pharmacist', notif.rowCount === 1 && notif.rows[0].target_role === 'pharmacist' && notif.rows[0].payload.rxId === rx.json.id);

const rows = await dbQuery(`SELECT count(*)::int AS n FROM prescriptions WHERE id = $1`, [rx.json.id]);
check('prescription persisted once', rows.rows[0].n === 1);

// ---------------------------------------------------------------- qty tampering
const tamper = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medA.id, units: 1, freq: 1, days: 1, qty: 999 }] },
});
check('client qty rejected -> 400 rx_client_qty', tamper.status === 400 && tamper.json?.code === 'rx_client_qty');

// ---------------------------------------------------------------- validation
const noItems = await call('POST', `/api/visits/${visitId}/rx`, { token: doctorToken, body: { items: [] } });
check('empty items -> 400 rx_bad_items', noItems.status === 400 && noItems.json?.code === 'rx_bad_items');
const tooMany = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: Array.from({ length: 31 }, () => ({ medicineId: medA.id, units: 1, freq: 1, days: 1 })) },
});
check('31 items -> 400 rx_bad_items', tooMany.status === 400 && tooMany.json?.code === 'rx_bad_items');
const dup = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medA.id, units: 1, freq: 1, days: 1 }, { medicineId: medA.id, units: 1, freq: 1, days: 1 }] },
});
check('duplicate medicineId -> 400 rx_duplicate_medicine', dup.status === 400 && dup.json?.code === 'rx_duplicate_medicine');
for (const [label, item] of [
  ['units 0', { medicineId: medA.id, units: 0, freq: 1, days: 1 }],
  ['freq 5', { medicineId: medA.id, units: 1, freq: 5, days: 1 }],
  ['days 0', { medicineId: medA.id, units: 1, freq: 1, days: 0 }],
  ['days 91', { medicineId: medA.id, units: 1, freq: 1, days: 91 }],
  ['units 1.5', { medicineId: medA.id, units: 1.5, freq: 1, days: 1 }],
]) {
  const bad = await call('POST', `/api/visits/${visitId}/rx`, { token: doctorToken, body: { items: [item] } });
  check(`${label} -> 400 rx_bad_dose`, bad.status === 400 && bad.json?.code === 'rx_bad_dose');
}
const unknownMed = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: 99999999, units: 1, freq: 1, days: 1 }] },
});
check('unknown medicine -> 404', unknownMed.status === 404 && unknownMed.json?.code === 'medicine_not_found');

// ---------------------------------------------------------------- allergy flow
const allergicMed = await createMedicine('Allergic', { allergyKeys: 'penicillin' });
await receiveBatch(allergicMed.id);
const before = await dbQuery(`SELECT count(*)::int AS n FROM prescriptions WHERE visit_id = $1`, [visitId]);
const allergyTry = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: allergicMed.id, units: 1, freq: 1, days: 1 }] },
});
check('allergy without confirm -> 409 allergy_confirm_required', allergyTry.status === 409 && allergyTry.json?.code === 'allergy_confirm_required');
check('allergy hits detail', allergyTry.json?.details?.hits?.some((h) => h.medicineId === allergicMed.id && h.key === 'penicillin'));
const after = await dbQuery(`SELECT count(*)::int AS n FROM prescriptions WHERE visit_id = $1`, [visitId]);
check('nothing saved on allergy conflict', before.rows[0].n === after.rows[0].n);
const allergyOk = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: allergicMed.id, units: 1, freq: 1, days: 1 }], confirmAllergy: true },
});
check('allergy with confirm -> 201', allergyOk.status === 201);

// whole-token matching: "penicillin" does not match the key "penicillins"
const partialMed = await createMedicine('Partial', { allergyKeys: 'penicillins' });
await receiveBatch(partialMed.id);
const partial = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: partialMed.id, units: 1, freq: 1, days: 1 }] },
});
check('whole-token match only (penicillins != penicillin)', partial.status === 201);

// ---------------------------------------------------------------- inactive medicine
const inactiveMed = await createMedicine('Inactive');
await receiveBatch(inactiveMed.id);
await call('PATCH', `/api/medicines/${inactiveMed.id}`, { token: pharmToken, body: { active: false } });
const inactive = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: inactiveMed.id, units: 1, freq: 1, days: 1 }] },
});
check('inactive medicine -> 409 medicine_inactive', inactive.status === 409 && inactive.json?.code === 'medicine_inactive');

// ---------------------------------------------------------------- expired-only stock
const expiredMed = await createMedicine('OnlyExpired');
await dbQuery(`INSERT INTO med_batches (medicine_id, lot, expiry, qty, note) VALUES ($1, $2, $3, 5, NULL)`, [
  expiredMed.id,
  `OLD-${stamp}`,
  '2020-01-01',
]);
await dbQuery(`UPDATE medicines SET stock = 5 WHERE id = $1`, [expiredMed.id]);
const expired = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: expiredMed.id, units: 1, freq: 1, days: 1 }] },
});
check('expired-only stock -> 409 expired_stock', expired.status === 409 && expired.json?.code === 'expired_stock');

// zero stock is allowed (the pharmacist handles shortages)
const noStockMed = await createMedicine('NoStock');
const noStock = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: noStockMed.id, units: 1, freq: 1, days: 1 }] },
});
check('zero stock medicine allowed', noStock.status === 201);

// ---------------------------------------------------------------- roles
for (const [label, token] of [
  ['reception', receptionToken],
  ['pharmacist', pharmToken],
  ['lab', labToken],
  ['purchasing', purchasingToken],
]) {
  const r = await call('POST', `/api/visits/${visitId}/rx`, {
    token,
    body: { items: [{ medicineId: medA.id, units: 1, freq: 1, days: 1 }] },
  });
  check(`${label} create rx -> 403`, r.status === 403);
}
const anon = await call('POST', `/api/visits/${visitId}/rx`, { body: { items: [] } });
check('anonymous create rx -> 401', anon.status === 401);

// ---------------------------------------------------------------- doctor scoping
const foreign = await call('POST', `/api/visits/${visitId}/rx`, {
  token: doctor2Token,
  body: { items: [{ medicineId: medA.id, units: 1, freq: 1, days: 1 }] },
});
check('foreign doctor -> 404', foreign.status === 404);
const foreignVisit = await call('POST', `/api/visits/99999999/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medA.id, units: 1, freq: 1, days: 1 }] },
});
check('unknown visit -> 404', foreignVisit.status === 404);

// ---------------------------------------------------------------- closed visit
const closedVisit = await startVisit(patientId, doctorId, '11:00');
await call('POST', `/api/visits/${closedVisit.id}/finish`, { token: doctorToken });
const closed = await call('POST', `/api/visits/${closedVisit.id}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medA.id, units: 1, freq: 1, days: 1 }] },
});
check('closed visit -> 409 visit_closed', closed.status === 409 && closed.json?.code === 'visit_closed');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
