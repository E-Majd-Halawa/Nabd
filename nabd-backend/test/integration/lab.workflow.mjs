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
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'lab', 0, true) ON CONFLICT (username) DO NOTHING`, ['lw_lab', hash]);
const labToken = await login('lw_lab', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(33);

async function mkPatient(name) {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `058${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01' } });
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

// ---------------------------------------------------------------- full flow
const patientF = await mkPatient('Flow');
const visitF = await mkVisit(patientF);
const testF = await mkLabTest('FlowTest');
const rf = await call('POST', `/api/visits/${visitF}/lab`, { token: doctorToken, body: { tests: [{ testId: testF.id }] } });
const reqId = rf.json.id;
const recv = await call('PATCH', `/api/lab/${reqId}/receive`, { token: labToken });
check('receive -> 200', recv.status === 200);
check('status run', recv.json?.status === 'قيد التنفيذ');

// partial results draft
const draft = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: testF.id, result: '14' }], version: recv.json.version } });
check('draft -> 200', draft.status === 200);
check('draft status unchanged (run)', draft.json?.status === 'قيد التنفيذ');
const item = draft.json?.items?.[0];
check('flag computed طبيعي', item?.flag === 'طبيعي' && item?.result === '14');

// approve
const appr = await call('POST', `/api/lab/${reqId}/approve`, { token: labToken, body: { version: draft.json.version } });
check('approve -> 200', appr.status === 200);
check('status مكتمل', appr.json?.status === 'مكتمل');

// notification
const notif = await dbQuery(`SELECT type, target_role FROM notifications WHERE type = 'lab_done' ORDER BY id DESC LIMIT 1`);
check('lab_done notification for doctor role', notif.rowCount === 1 && notif.rows[0].target_role === 'doctor');

// 409 after completion
const again = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: testF.id, result: '15' }], version: appr.json.version } });
check('lab edit after complete -> 403', again.status === 403);
const appr2 = await call('POST', `/api/lab/${reqId}/approve`, { token: labToken, body: { version: appr.json.version } });
check('approve again -> 409', appr2.status === 409);

// ---------------------------------------------------------------- flag out of range
const patientO = await mkPatient('Flag');
const visitO = await mkVisit(patientO);
const testO = await mkLabTest('FlagTest');
const ro = await call('POST', `/api/visits/${visitO}/lab`, { token: doctorToken, body: { tests: [{ testId: testO.id }] } });
const reqO = ro.json.id;
await call('PATCH', `/api/lab/${reqO}/receive`, { token: labToken });
const high = await call('PUT', `/api/lab/${reqO}/results`, { token: labToken, body: { items: [{ testId: testO.id, result: '20' }], version: (await dbQuery(`SELECT version FROM lab_requests WHERE id=$1`, [reqO])).rows[0].version } });
check('high flag مرتفع', high.json?.items?.[0]?.flag === 'مرتفع');
// approve requires completeness; missing none now, but test incomplete separately

// ---------------------------------------------------------------- incomplete approve -> 400
const patientI = await mkPatient('Incomplete');
const visitI = await mkVisit(patientI);
const testI = await mkLabTest('IncompleteTest');
const ri = await call('POST', `/api/visits/${visitI}/lab`, { token: doctorToken, body: { tests: [{ testId: testI.id }] } });
const reqI = ri.json.id;
const recI = await call('PATCH', `/api/lab/${reqI}/receive`, { token: labToken });
const incompleteAppr = await call('POST', `/api/lab/${reqI}/approve`, { token: labToken, body: { version: recI.json.version } });
check('approve incomplete -> 400 results_incomplete', incompleteAppr.status === 400 && incompleteAppr.json?.code === 'results_incomplete');

// ---------------------------------------------------------------- client flag ignored
const patientC = await mkPatient('ClientFlag');
const visitC = await mkVisit(patientC);
const testC = await mkLabTest('ClientFlagTest');
const rc = await call('POST', `/api/visits/${visitC}/lab`, { token: doctorToken, body: { tests: [{ testId: testC.id }] } });
const reqC = rc.json.id;
const recC = await call('PATCH', `/api/lab/${reqC}/receive`, { token: labToken });
const draftC = await call('PUT', `/api/lab/${reqC}/results`, { token: labToken, body: { items: [{ testId: testC.id, result: '20', flag: 'طبيعي' }], version: recC.json.version } });
check('client flag ignored -> مرتفع', draftC.json?.items?.[0]?.flag === 'مرتفع');

// ---------------------------------------------------------------- stale version
const stale = await call('PUT', `/api/lab/${reqC}/results`, { token: labToken, body: { items: [{ testId: testC.id, result: '15' }], version: 999 } });
check('stale version -> 409 stale', stale.status === 409 && stale.json?.code === 'stale');

// ---------------------------------------------------------------- role negatives
const anonR = await call('PUT', `/api/lab/${reqId}/results`, { body: { items: [{ testId: testF.id, result: '1' }], version: 1 } });
check('anonymous results -> 401', anonR.status === 401);
const recR = await call('PUT', `/api/lab/${reqId}/results`, { token: receptionToken, body: { items: [{ testId: testF.id, result: '1' }], version: 1 } });
check('reception results -> 403', recR.status === 403);
const docR = await call('PUT', `/api/lab/${reqId}/results`, { token: doctorToken, body: { items: [{ testId: testF.id, result: '1' }], version: 1 } });
check('doctor results -> 403', docR.status === 403);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);