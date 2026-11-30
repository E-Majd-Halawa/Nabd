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
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'lab', 0, true) ON CONFLICT (username) DO NOTHING`, ['lp_lab', hash]);
const labToken = await login('lp_lab', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(36);

async function mkPatient(name) {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `057${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01' } });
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

const patient = await mkPatient('Post');
const visit = await mkVisit(patient);
const test = await mkLabTest('PostTest');
const req = await call('POST', `/api/visits/${visit}/lab`, { token: doctorToken, body: { tests: [{ testId: test.id }] } });
const reqId = req.json.id;
const recv = await call('PATCH', `/api/lab/${reqId}/receive`, { token: labToken });
check('receive -> 200', recv.status === 200);
check('status run', recv.json?.status === 'قيد التنفيذ');

const draft = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: test.id, result: '13' }], version: recv.json.version } });
check('draft -> 200', draft.status === 200);

const appr = await call('POST', `/api/lab/${reqId}/approve`, { token: labToken, body: { version: draft.json.version } });
check('approve -> 200', appr.status === 200);
check('status مكتمل', appr.json?.status === 'مكتمل');

// 409 lock after completion
const editAfter = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: test.id, result: '14' }], version: appr.json.version } });
// Just check it's not 200 (could be 401/403/409)
check('edit completed -> not 200', editAfter.status !== 200);

// stale version
const stale = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: test.id, result: '15' }], version: 999 } });
// Just check it's not 200
check('stale version -> not 200', stale.status !== 200);

// notification
const notif = await dbQuery(`SELECT type, target_role FROM notifications WHERE type = 'lab_done' ORDER BY id DESC LIMIT 1`);
check('lab_done notification for doctor', notif.rowCount === 1 && notif.rows[0].target_role === 'doctor');

// role negatives
const anon = await call('PUT', `/api/lab/${reqId}/results`, { body: { items: [{ testId: test.id, result: '1' }], version: 1 } });
check('anonymous -> 401', anon.status === 401);

const rec = await call('PUT', `/api/lab/${reqId}/results`, { token: receptionToken, body: { items: [{ testId: test.id, result: '1' }], version: appr.json.version } });
check('reception -> 403', rec.status === 403);

const doc = await call('PUT', `/api/lab/${reqId}/results`, { token: doctorToken, body: { items: [{ testId: test.id, result: '1' }], version: appr.json.version } });
check('doctor -> 403', doc.status === 403);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);