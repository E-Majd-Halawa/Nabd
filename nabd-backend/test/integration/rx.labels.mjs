import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';

let passed = 0;
let failed = 0;
function check(label, cond, extra = '') {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label, extra); failed += 1; }
}

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

const stamp = Date.now();
const hash = bcrypt.hashSync('Role#1234', 10);
for (const [uname, role] of [['l_pharm', 'pharmacist'], ['l_lab', 'lab'], ['l_purchasing', 'purchasing']]) {
  await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`, [uname, hash, role]);
}
const pharmToken = await login('l_pharm', 'Role#1234');
const labToken = await login('l_lab', 'Role#1234');
const purchasingToken = await login('l_purchasing', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(29);

async function mkPatient(name) {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `054${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01' } });
  if (r.status !== 201) throw new Error(`patient: ${JSON.stringify(r.json)}`);
  return r.json.id;
}
let timeSeq = 0;
function nextTime() {
  timeSeq += 1;
  const h = 8 + Math.floor((timeSeq - 1) / 4);
  const m = ((timeSeq - 1) % 4) * 15;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
async function mkVisit(patientId) {
  const appt = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId, patientId, date: DATE, time: nextTime() } });
  if (appt.status !== 201) throw new Error(`appt: ${JSON.stringify(appt.json)}`);
  const v = await call('POST', `/api/visits/start/${appt.json.id}`, { token: doctorToken });
  if (v.status !== 201) throw new Error(`visit: ${JSON.stringify(v.json)}`);
  return v.json.id;
}
async function mkMedicine(name) {
  const r = await call('POST', '/api/medicines', { token: pharmToken, body: { name: `${name}-${stamp}`, strength: '500mg', form: 'tablet', price: 2.5, minStock: 0 } });
  if (r.status !== 201) throw new Error(`med: ${JSON.stringify(r.json)}`);
  await call('POST', `/api/medicines/${r.json.id}/batches`, { token: pharmToken, body: { lot: `LB-${stamp}`, expiry: '2030-01-01', qty: 10 } });
  return r.json.id;
}

const patientL = await mkPatient('Label');
const visitL = await mkVisit(patientL);
const medL = await mkMedicine('LabelMed');
const rxL = await (async () => {
  const r = await call('POST', `/api/visits/${visitL}/rx`, { token: doctorToken, body: { items: [{ medicineId: medL, units: 2, freq: 3, days: 5, note: 'after meals' }], confirmAllergy: true } });
  if (r.status !== 201) throw new Error(`rx: ${JSON.stringify(r.json)}`);
  return r.json.id;
})();
// dispense fully so labels exist
await call('POST', `/api/rx/${rxL}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': `lb${stamp}` }, body: { items: [{ medicineId: medL, qty: 10 }], confirmAllergy: true } });

// ---------------------------------------------------------------- labels
const labels = await call('GET', `/api/rx/${rxL}/labels`, { token: pharmToken });
check('labels -> 200', labels.status === 200);
check('labels has one entry (fully dispensed)', Array.isArray(labels.json) && labels.json.length === 1);
const lb = labels.json?.[0];
check('label has patientName/medicine/strength/form/dosageText/days/note/dispensedAt/lot',
  lb && ['patientName', 'medicine', 'strength', 'form', 'dosageText', 'days', 'note', 'dispensedAt', 'lot'].every((k) => Object.prototype.hasOwnProperty.call(lb, k)));
check('dosageText matches frontend format', lb?.dosageText === '2 × 3 — 5 يوم');
check('lot present', typeof lb?.lot === 'string' && lb.lot.length > 0);

// undispensed items excluded: create a second rx, do not dispense -> labels empty
const patientU = await mkPatient('Undisp');
const visitU = await mkVisit(patientU);
const medU = await mkMedicine('UndispMed');
const rxU = await (async () => {
  const r = await call('POST', `/api/visits/${visitU}/rx`, { token: doctorToken, body: { items: [{ medicineId: medU, units: 1, freq: 1, days: 1 }], confirmAllergy: true } });
  if (r.status !== 201) throw new Error(`rx: ${JSON.stringify(r.json)}`);
  return r.json.id;
})();
const labelsU = await call('GET', `/api/rx/${rxU}/labels`, { token: pharmToken });
check('undispensed rx labels -> empty array', Array.isArray(labelsU.json) && labelsU.json.length === 0);

// ---------------------------------------------------------------- role matrix on labels
for (const [label, token] of [
  ['reception', receptionToken],
  ['doctor', doctorToken],
  ['lab', labToken],
  ['purchasing', purchasingToken],
]) {
  const r = await call('GET', `/api/rx/${rxL}/labels`, { token });
  check(`${label} labels -> 403`, r.status === 403);
}
const anonL = await call('GET', `/api/rx/${rxL}/labels`);
check('anonymous labels -> 401', anonL.status === 401);
const adminL = await call('GET', `/api/rx/${rxL}/labels`, { token: adminToken });
check('admin labels -> 200', adminL.status === 200);

// ---------------------------------------------------------------- print
const print = await call('GET', `/api/rx/${rxL}/print`, { token: doctorToken });
check('doctor print own -> 200', print.status === 200);
check('print has clinic/doctor/patient/diagnosis/items/status/date',
  print.json && ['clinic', 'doctor', 'patient', 'diagnosis', 'items', 'status', 'date'].every((k) => Object.prototype.hasOwnProperty.call(print.json, k)));

// patient filtered by role
const printPharm = await call('GET', `/api/rx/${rxL}/print`, { token: pharmToken });
check('pharmacist print -> 200', printPharm.status === 200);
// reception/lab/purchasing 403
for (const [label, token] of [
  ['reception', receptionToken],
  ['lab', labToken],
  ['purchasing', purchasingToken],
]) {
  const r = await call('GET', `/api/rx/${rxL}/print`, { token });
  check(`${label} print -> 403`, r.status === 403);
}
const anonP = await call('GET', `/api/rx/${rxL}/print`);
check('anonymous print -> 401', anonP.status === 401);

// doctor foreign 404
const doc2 = await dbQuery(`INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, NULL) RETURNING id`, [`Dr LForeign ${stamp}`]);
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id) VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`, ['l_doc2', hash, doc2.rows[0].id]);
const foreignToken = await login('l_doc2', 'Role#1234');
const foreignPrint = await call('GET', `/api/rx/${rxL}/print`, { token: foreignToken });
check('foreign doctor print -> 404', foreignPrint.status === 404);
const foreignLabels = await call('GET', `/api/rx/${rxL}/labels`, { token: foreignToken });
check('foreign doctor labels -> 403 (no rx.dispense)', foreignLabels.status === 403);

// patient fields per role: pharmacist print patient should be filtered
check('pharmacist print patient is an object or null', printPharm.json?.patient === null || typeof printPharm.json?.patient === 'object');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
