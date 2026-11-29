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
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'lab', 0, true) ON CONFLICT (username) DO NOTHING`, ['lam_lab', hash]);
const labToken = await login('lam_lab', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(35);

async function mkPatient(name) {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `056${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01' } });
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
async function mkLabTest(name) {
  const r = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `${name}-${stamp}`, category: 'Hematology', kind: 'number', unit: 'g/dL', low: '12', high: '16', price: 25.5 } });
  if (r.status !== 201) throw new Error(`labtest: ${JSON.stringify(r.json)}`);
  return r.json;
}

const patient = await mkPatient('Amend');
const visit = await mkVisit(patient);
const test = await mkLabTest('AmendTest');
const req = await call('POST', `/api/visits/${visit}/lab`, { token: doctorToken, body: { tests: [{ testId: test.id }] } });
const reqId = req.json.id;
const recv = await call('PATCH', `/api/lab/${reqId}/receive`, { token: labToken });
const draft = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: test.id, result: '13' }], version: recv.json.version } });
const appr = await call('POST', `/api/lab/${reqId}/approve`, { token: labToken, body: { version: draft.json.version } });
check('approved', appr.status === 200);

// lab role cannot amend
const labAmend = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: test.id, result: '14' }], version: appr.json.version, reason: 'lab trying to amend this result now' } });
check('lab amend -> 403', labAmend.status === 403);

// admin without reason -> 400
const noReason = await call('PUT', `/api/lab/${reqId}/results`, { token: adminToken, body: { items: [{ testId: test.id, result: '14' }], version: appr.json.version } });
check('admin no reason -> 400', noReason.status === 400);

// admin short reason -> 400
const shortReason = await call('PUT', `/api/lab/${reqId}/results`, { token: adminToken, body: { items: [{ testId: test.id, result: '14' }], version: appr.json.version, reason: 'short' } });
check('admin short reason -> 400', shortReason.status === 400);

// no-op -> 400 no_changes
const noOp = await call('PUT', `/api/lab/${reqId}/results`, { token: adminToken, body: { items: [{ testId: test.id, result: '13' }], version: appr.json.version, reason: 'trying identical value amendment' } });
check('no-op -> 400 no_changes', noOp.status === 400 && noOp.json?.code === 'no_changes');

// stale version
const stale = await call('PUT', `/api/lab/${reqId}/results`, { token: adminToken, body: { items: [{ testId: test.id, result: '14' }], version: 999, reason: 'stale version amendment attempt' } });
check('stale -> 409', stale.status === 409 && stale.json?.code === 'stale');

// successful amendment
const amend = await call('PUT', `/api/lab/${reqId}/results`, { token: adminToken, body: { items: [{ testId: test.id, result: '14' }], version: appr.json.version, reason: 'corrected after review of sample' } });
check('amend -> 200', amend.status === 200);
check('amendedAt present', amend.json?.amendedAt !== null && amend.json?.amendedAt !== undefined);
check('amendCount 1', amend.json?.amendCount === 1);

// audit row
const audit = await dbQuery(`SELECT meta FROM audit_log WHERE action = 'lab.amend' ORDER BY id DESC LIMIT 1`);
check('audit row exists', audit.rowCount === 1);
const meta = audit.rows[0]?.meta;
check('audit meta has requestId', meta?.requestId === reqId);
check('audit meta has reason', typeof meta?.reason === 'string');
check('audit meta changes has testId', Array.isArray(meta?.changes) && meta.changes[0]?.testId === test.id);

// notification
const notif = await dbQuery(`SELECT type, target_role FROM notifications WHERE type = 'lab_amended' ORDER BY id DESC LIMIT 1`);
check('lab_amended notification for doctor', notif.rowCount === 1 && notif.rows[0].target_role === 'doctor');

// report shows amended
const rep = await call('GET', `/api/lab/${reqId}/report`, { token: adminToken });
check('report amended true', rep.json?.amended === true);
check('report amendedAt present', rep.json?.amendedAt !== null && rep.json?.amendedAt !== undefined);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);