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
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'lab', 0, true) ON CONFLICT (username) DO NOTHING`, ['lrp_lab', hash]);
const labToken = await login('lrp_lab', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(34);

async function mkPatient(name) {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `059${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01' } });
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

const patient = await mkPatient('Report');
const visit = await mkVisit(patient);
const test = await mkLabTest('ReportTest');
const req = await call('POST', `/api/visits/${visit}/lab`, { token: doctorToken, body: { priority: 'مستعجل', clinical: 'cbc', tests: [{ testId: test.id }] } });
const reqId = req.json.id;
const recv = await call('PATCH', `/api/lab/${reqId}/receive`, { token: labToken });
const draft = await call('PUT', `/api/lab/${reqId}/results`, { token: labToken, body: { items: [{ testId: test.id, result: '13' }], version: recv.json.version } });
const appr = await call('POST', `/api/lab/${reqId}/approve`, { token: labToken, body: { version: draft.json.version } });


// report before? already approved. Test unavailable before approval separately
const rep = await call('GET', `/api/lab/${reqId}/report`, { token: labToken });

check('report -> 200', rep.status === 200);
check('report has items with snapshot ranges', rep.json?.items?.[0]?.low === '12' && rep.json.items[0].high === '16' && rep.json.items[0].unit === 'g/dL');
check('report flag طبيعي', rep.json?.items?.[0]?.flag === 'طبيعي');
check('report priority مستعجل', rep.json?.priority === 'مستعجل');
check('report doneBy present', rep.json?.doneBy !== null && rep.json?.doneBy !== undefined);

// snapshot preservation after catalog edit
await call('PATCH', `/api/lab/tests/${test.id}`, { token: labToken, body: { price: 999, low: '1', high: '2', unit: 'x' } });
const rep2 = await call('GET', `/api/lab/${reqId}/report`, { token: labToken });
check('snapshot preserved after catalog edit', rep2.json?.items?.[0]?.low === '12' && rep2.json.items[0].high === '16' && rep2.json.items[0].unit === 'g/dL');

// unavailable before approval
const patient2 = await mkPatient('Unapproved');
const visit2 = await mkVisit(patient2);
const test2 = await mkLabTest('UnapprovedTest');
const req2 = await call('POST', `/api/visits/${visit2}/lab`, { token: doctorToken, body: { tests: [{ testId: test2.id }] } });
const unapp = await call('GET', `/api/lab/${req2.json.id}/report`, { token: labToken });
check('unapproved report -> 409 lab_not_approved', unapp.status === 409 && unapp.json?.code === 'lab_not_approved');

// foreign doctor 404
const doc2 = await dbQuery(`INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, NULL) RETURNING id`, [`Dr RForeign ${stamp}`]);
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id) VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`, ['lrp_doc2', hash, doc2.rows[0].id]);
const foreignToken = await login('lrp_doc2', 'Role#1234');
const foreignRep = await call('GET', `/api/lab/${reqId}/report`, { token: foreignToken });
check('foreign doctor report -> 404', foreignRep.status === 404);

// role negatives
const anon = await call('GET', `/api/lab/${reqId}/report`);
check('anonymous report -> 401', anon.status === 401);
const rec = await call('GET', `/api/lab/${reqId}/report`, { token: receptionToken });
check('reception report -> 403', rec.status === 403);

// GET /visits/:id/lab
const vlab = await call('GET', `/api/visits/${visit}/lab`, { token: doctorToken });
check('visit lab list -> 200', vlab.status === 200 && Array.isArray(vlab.json));
const foreignVlab = await call('GET', `/api/visits/${visit}/lab`, { token: foreignToken });
check('foreign doctor visit lab -> 404', foreignVlab.status === 404);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);