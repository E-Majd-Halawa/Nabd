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
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'lab', 0, true) ON CONFLICT (username) DO NOTHING`, ['lr_lab', hash]);
const labToken = await login('lr_lab', 'Role#1234');
const pharmToken = labToken; // alias for role-negative (pharmacist lacks visit.write)

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(31);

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

// ---------------------------------------------------------------- happy path
const patientH = await mkPatient('LabReq');
const visitH = await mkVisit(patientH);
const testH = await mkLabTest('CBC');
const lr = await call('POST', `/api/visits/${visitH}/lab`, {
  token: doctorToken,
  body: { priority: 'مستعجل', clinical: 'suspected anemia', tests: [{ testId: testH.id }] },
});
check('lab request -> 201', lr.status === 201);
check('priority persisted', lr.json?.priority === 'مستعجل');
check('clinical persisted', lr.json?.clinical === 'suspected anemia');
check('status = جيد', lr.json?.status === 'جديد');
check('item snapshot name/unit/low/high/kind/price', lr.json?.items?.[0]?.name === testH.name && lr.json.items[0].unit === 'g/dL' && lr.json.items[0].low === '12' && lr.json.items[0].high === '16' && lr.json.items[0].kind === 'number' && Number(lr.json.items[0].price) === 25.5);

// notification
const notif = await dbQuery(`SELECT type, target_role FROM notifications WHERE type = 'lab_new' ORDER BY id DESC LIMIT 1`);
check('lab_new notification for lab role', notif.rowCount === 1 && notif.rows[0].target_role === 'lab');

// invoice lines added
const inv = await dbQuery(`SELECT id, situation FROM invoices WHERE visit_id = $1`, [visitH]);
check('invoice lines (lab) created', (await dbQuery(`SELECT count(*)::int AS n FROM invoice_lines WHERE invoice_id = $1 AND src = 'lab'`, [inv.rows[0].id])).rows[0].n === 1);

// ---------------------------------------------------------------- snapshot immutability
await call('PATCH', `/api/lab/tests/${testH.id}`, { token: labToken, body: { price: 999, low: '1', high: '2' } });
const lrAfter = await dbQuery(`SELECT items FROM lab_requests WHERE id = $1`, [lr.json.id]);
const item = lrAfter.rows[0].items[0];
check('snapshot price unchanged after catalog update', Number(item.price) === 25.5);
check('snapshot low/high unchanged', item.low === '12' && item.high === '16');

// ---------------------------------------------------------------- closed invoice untouched
const patientC = await mkPatient('ClosedLab');
const visitC = await mkVisit(patientC);
const testC = await mkLabTest('CBCClosed');
const invC = await dbQuery(`SELECT id FROM invoices WHERE visit_id = $1`, [visitC]);
await dbQuery(`UPDATE invoices SET situation = 'مغلقة' WHERE id = $1`, [invC.rows[0].id]);
const lrC = await call('POST', `/api/visits/${visitC}/lab`, { token: doctorToken, body: { priority: 'عادي', tests: [{ testId: testC.id }] } });
check('lab request on closed invoice -> 201', lrC.status === 201);
const linesC = await dbQuery(`SELECT count(*)::int AS n FROM invoice_lines WHERE invoice_id = $1 AND src = 'lab'`, [invC.rows[0].id]);
check('closed invoice: no lab lines added', linesC.rows[0].n === 0);

// ---------------------------------------------------------------- inactive test rejected
const testI = await mkLabTest('InactiveTest');
await call('PATCH', `/api/lab/tests/${testI.id}`, { token: labToken, body: { active: false } });
const patientI = await mkPatient('InactiveLab');
const visitI = await mkVisit(patientI);
const lrI = await call('POST', `/api/visits/${visitI}/lab`, { token: doctorToken, body: { tests: [{ testId: testI.id }] } });
check('inactive test -> 400', lrI.status === 400);

// ---------------------------------------------------------------- duplicate testId
const patientD = await mkPatient('DupLab');
const visitD = await mkVisit(patientD);
const testD = await mkLabTest('DupTest');
const lrD = await call('POST', `/api/visits/${visitD}/lab`, { token: doctorToken, body: { tests: [{ testId: testD.id }, { testId: testD.id }] } });
check('duplicate testId -> 400', lrD.status === 400);

// ---------------------------------------------------------------- 41 tests -> 400
const patient41 = await mkPatient('ManyLab');
const visit41 = await mkVisit(patient41);
const manyTests = Array.from({ length: 41 }, (_, i) => ({ testId: testH.id }));
const lr41 = await call('POST', `/api/visits/${visit41}/lab`, { token: doctorToken, body: { tests: manyTests } });
check('41 tests -> 400', lr41.status === 400);

// ---------------------------------------------------------------- unknown testId
const patientU = await mkPatient('UnknownLab');
const visitU = await mkVisit(patientU);
const lrU = await call('POST', `/api/visits/${visitU}/lab`, { token: doctorToken, body: { tests: [{ testId: 99999999 }] } });
check('unknown testId -> 400', lrU.status === 400);

// ---------------------------------------------------------------- foreign doctor 404
const doc2 = await dbQuery(`INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, NULL) RETURNING id`, [`Dr LForeign2 ${stamp}`]);
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id) VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`, ['lr_doc2', hash, doc2.rows[0].id]);
const foreignToken = await login('lr_doc2', 'Role#1234');
const foreignLr = await call('POST', `/api/visits/${visitH}/lab`, { token: foreignToken, body: { tests: [{ testId: testH.id }] } });
check('foreign doctor -> 404', foreignLr.status === 404);

// ---------------------------------------------------------------- closed visit
const patientCV = await mkPatient('ClosedVisitLab');
const visitCV = await mkVisit(patientCV);
await call('POST', `/api/visits/${visitCV}/finish`, { token: doctorToken });
const lrCV = await call('POST', `/api/visits/${visitCV}/lab`, { token: doctorToken, body: { tests: [{ testId: testH.id }] } });
check('closed visit -> 409 visit_closed', lrCV.status === 409 && lrCV.json?.code === 'visit_closed');

// ---------------------------------------------------------------- role negatives
for (const [label, token] of [['reception', receptionToken], ['pharmacist', pharmToken], ['lab', labToken]]) {
  const r = await call('POST', `/api/visits/${visitH}/lab`, { token, body: { tests: [{ testId: testH.id }] } });
  check(`${label} -> 403`, r.status === 403);
}
const anon = await call('POST', `/api/visits/${visitH}/lab`, { body: { tests: [{ testId: testH.id }] } });
check('anonymous -> 401', anon.status === 401);

// ---------------------------------------------------------------- invoice rebuild across multiple requests
const patientM = await mkPatient('MultiLab');
const visitM = await mkVisit(patientM);
const testM1 = await mkLabTest('Multi1');
const testM2 = await mkLabTest('Multi2');
await call('POST', `/api/visits/${visitM}/lab`, { token: doctorToken, body: { tests: [{ testId: testM1.id }] } });
await call('POST', `/api/visits/${visitM}/lab`, { token: doctorToken, body: { tests: [{ testId: testM2.id }] } });
const invM = await dbQuery(`SELECT id FROM invoices WHERE visit_id = $1`, [visitM]);
const labLines = await dbQuery(`SELECT count(*)::int AS n FROM invoice_lines WHERE invoice_id = $1 AND src = 'lab'`, [invM.rows[0].id]);
check('invoice lab lines = 2 (across requests)', labLines.rows[0].n === 2);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
