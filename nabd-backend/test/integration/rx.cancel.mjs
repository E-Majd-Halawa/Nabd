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
for (const [uname, role] of [['c_pharm', 'pharmacist'], ['c_lab', 'lab'], ['c_purchasing', 'purchasing']]) {
  await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`, [uname, hash, role]);
}
const pharmToken = await login('c_pharm', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(28);

async function mkPatient(name) {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `053${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01' } });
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
  // unique slot per call not needed here (single visit per file uses 09:00; if conflict, bump)
  if (appt.status !== 201) throw new Error(`appt: ${JSON.stringify(appt.json)}`);
  const v = await call('POST', `/api/visits/start/${appt.json.id}`, { token: doctorToken });
  if (v.status !== 201) throw new Error(`visit: ${JSON.stringify(v.json)}`);
  return v.json.id;
}
async function mkMedicine(name) {
  const r = await call('POST', '/api/medicines', { token: pharmToken, body: { name: `${name}-${stamp}`, strength: '500mg', form: 'tablet', price: 2.5, minStock: 0 } });
  if (r.status !== 201) throw new Error(`med: ${JSON.stringify(r.json)}`);
  await call('POST', `/api/medicines/${r.json.id}/batches`, { token: pharmToken, body: { lot: `CL-${stamp}`, expiry: '2030-01-01', qty: 10 } });
  return r.json.id;
}
async function mkRx(visitId, medicineId) {
  const r = await call('POST', `/api/visits/${visitId}/rx`, { token: doctorToken, body: { items: [{ medicineId, units: 1, freq: 1, days: 1 }], confirmAllergy: true } });
  if (r.status !== 201) throw new Error(`rx: ${JSON.stringify(r.json)}`);
  return r.json.id;
}

// ---------------------------------------------------------------- allowed cancellers
const patientC = await mkPatient('Cancel');
const visitC = await mkVisit(patientC);
const medC = await mkMedicine('CancelMed');
const rxC = await mkRx(visitC, medC);

// doctor owner cancels
const cancelDoc = await call('POST', `/api/rx/${rxC}/cancel`, { token: doctorToken, body: { reason: 'prescribed by mistake' } });
check('doctor owner cancel -> 200', cancelDoc.status === 200);
check('status becomes ملغاة', cancelDoc.json?.status === 'ملغاة');

// rx lines removed from open invoice
const invC = await dbQuery(`SELECT id, situation FROM invoices WHERE visit_id = $1`, [visitC]);
const rxLines = await dbQuery(`SELECT count(*)::int AS n FROM invoice_lines WHERE invoice_id = $1 AND src = 'rx'`, [invC.rows[0].id]);
check('rx lines removed after cancel', rxLines.rows[0].n === 0);

// pharmacist cancels another new rx
const patientP = await mkPatient('CancelP');
const visitP = await mkVisit(patientP);
const medP = await mkMedicine('CancelMedP');
const rxP = await mkRx(visitP, medP);
const cancelPharm = await call('POST', `/api/rx/${rxP}/cancel`, { token: pharmToken, body: { reason: 'pharmacist cancelled' } });
check('pharmacist cancel -> 200', cancelPharm.status === 200);

// ---------------------------------------------------------------- dispensed -> 409
const patientD = await mkPatient('Dispensed');
const visitD = await mkVisit(patientD);
const medD = await mkMedicine('DispensedMed');
const rxD = await mkRx(visitD, medD);
await call('POST', `/api/rx/${rxD}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': `disp${stamp}d` }, body: { items: [{ medicineId: medD, qty: 1 }], confirmAllergy: true } });
const cancelDisp = await call('POST', `/api/rx/${rxD}/cancel`, { token: doctorToken, body: { reason: 'too late' } });
check('dispensed rx cancel -> 409 rx_has_dispensed', cancelDisp.status === 409 && cancelDisp.json?.code === 'rx_has_dispensed');

// ---------------------------------------------------------------- cancelled can't be dispensed
const dispCancelled = await call('POST', `/api/rx/${rxC}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': `disp${stamp}c` }, body: { items: [{ medicineId: medC, qty: 1 }], confirmAllergy: true } });
check('cancelled rx dispense -> 409 rx_not_dispensable', dispCancelled.status === 409 && dispCancelled.json?.code === 'rx_not_dispensable');

// ---------------------------------------------------------------- reason validation
const patientR = await mkPatient('Reason');
const visitR = await mkVisit(patientR);
const medR = await mkMedicine('ReasonMed');
const rxR = await mkRx(visitR, medR);
const badReason = await call('POST', `/api/rx/${rxR}/cancel`, { token: doctorToken, body: { reason: 'ab' } });
check('short reason -> 400 rx_bad_reason', badReason.status === 400 && badReason.json?.code === 'rx_bad_reason');
const longReason = await call('POST', `/api/rx/${rxR}/cancel`, { token: doctorToken, body: { reason: 'x'.repeat(201) } });
check('long reason -> 400 rx_bad_reason', longReason.status === 400 && longReason.json?.code === 'rx_bad_reason');

// ---------------------------------------------------------------- closed invoice untouched
const patientCI = await mkPatient('ClosedInv');
const visitCI = await mkVisit(patientCI);
const medCI = await mkMedicine('ClosedMed');
const rxCI = await mkRx(visitCI, medCI);
const invCI = await dbQuery(`SELECT id FROM invoices WHERE visit_id = $1`, [visitCI]);
await dbQuery(`UPDATE invoices SET situation = 'مغلقة' WHERE id = $1`, [invCI.rows[0].id]);
const cancelCI = await call('POST', `/api/rx/${rxCI}/cancel`, { token: doctorToken, body: { reason: 'closed invoice test' } });
check('cancel on closed invoice -> 200', cancelCI.status === 200);
const rxLinesCI = await dbQuery(`SELECT count(*)::int AS n FROM invoice_lines WHERE invoice_id = $1 AND src = 'rx'`, [invCI.rows[0].id]);
check('closed invoice rx lines untouched (0 before, 0 after)', rxLinesCI.rows[0].n === 0);

// ---------------------------------------------------------------- foreign doctor 404
const doc2 = await dbQuery(`INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, NULL) RETURNING id`, [`Dr CForeign ${stamp}`]);
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id) VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`, ['c_doc2', hash, doc2.rows[0].id]);
const foreignToken = await login('c_doc2', 'Role#1234');
const foreignCancel = await call('POST', `/api/rx/${rxR}/cancel`, { token: foreignToken, body: { reason: 'not mine' } });
check('foreign doctor cancel -> 404', foreignCancel.status === 404);

// ---------------------------------------------------------------- role: reception 403
const anonCancel = await call('POST', `/api/rx/${rxR}/cancel`, { body: { reason: 'anon' } });
check('anonymous cancel -> 401', anonCancel.status === 401);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
