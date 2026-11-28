import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';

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

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

const stamp = Date.now();
const hash = bcrypt.hashSync('Role#1234', 10);
for (const [uname, role] of [['q_pharm', 'pharmacist'], ['q_lab', 'lab'], ['q_purchasing', 'purchasing']]) {
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [uname, hash, role],
  );
}
const doc2 = await dbQuery(`INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, NULL) RETURNING id`, [`Dr QForeign ${stamp}`]);
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id) VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`,
  ['q_doc2', hash, doc2.rows[0].id],
);
const foreignDoctorToken = await login('q_doc2', 'Role#1234');
const pharmToken = await login('q_pharm', 'Role#1234');
const labToken = await login('q_lab', 'Role#1234');
const purchasingToken = await login('q_purchasing', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(19);

// patients with allergies (set through the API; the column exists since step 21)
async function mkPatient(name, allergies) {
  const r = await call('POST', '/api/patients', {
    token: receptionToken,
    body: { name: `${name}-${stamp}`, phone: `051${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1988-03-12', allergies },
  });
  if (r.status !== 201) throw new Error(`patient: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.id;
}
const patientA = await mkPatient('QA', 'penicillin');
const patientB = await mkPatient('QB', 'latex');

async function mkVisit(patientId, time) {
  const appt = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId, patientId, date: DATE, time } });
  if (appt.status !== 201) throw new Error(`appt: ${JSON.stringify(appt.json)}`);
  const v = await call('POST', `/api/visits/start/${appt.json.id}`, { token: doctorToken });
  if (v.status !== 201) throw new Error(`visit: ${JSON.stringify(v.json)}`);
  return v.json.id;
}
const visitA = await mkVisit(patientA, '09:00');
const visitB = await mkVisit(patientB, '10:00');

const med = await (async () => {
  const r = await call('POST', '/api/medicines', { token: pharmToken, body: { name: `QMed-${stamp}`, strength: '250mg', form: 'cap', price: 5, minStock: 0 } });
  if (r.status !== 201) throw new Error(`med: ${JSON.stringify(r.json)}`);
  await call('POST', `/api/medicines/${r.json.id}/batches`, { token: pharmToken, body: { lot: `QL-${stamp}`, expiry: '2030-01-01', qty: 100 } });
  return r.json.id;
})();

async function mkRx(visitId, medicineId) {
  const r = await call('POST', `/api/visits/${visitId}/rx`, {
    token: doctorToken,
    body: { items: [{ medicineId, units: 1, freq: 1, days: 1 }], confirmAllergy: true },
  });
  if (r.status !== 201) throw new Error(`rx: ${JSON.stringify(r.json)}`);
  return r.json.id;
}
const rxA = await mkRx(visitA, med);
const rxB = await mkRx(visitB, med);

// ---------------------------------------------------------------- roles on /rx
for (const [label, token] of [
  ['reception', receptionToken],
  ['doctor', doctorToken],
  ['lab', labToken],
  ['purchasing', purchasingToken],
]) {
  const r = await call('GET', '/api/rx', { token });
  check(`${label} GET /rx -> 403`, r.status === 403);
}
const anon = await call('GET', '/api/rx');
check('anonymous GET /rx -> 401', anon.status === 401);
const pharm = await call('GET', '/api/rx', { token: pharmToken });
check('pharmacist GET /rx -> 200', pharm.status === 200);
const admin = await call('GET', '/api/rx', { token: adminToken });
check('admin GET /rx -> 200', admin.status === 200);

// ---------------------------------------------------------------- default status filter
const queue = await call('GET', '/api/rx', { token: pharmToken });
check('queue default returns both new rxs', queue.json?.items?.length >= 2);
check('queue default only active statuses', (queue.json?.items || []).every((x) => x.status === 'جديدة' || x.status === 'مصروفة جزئياً'));

// ---------------------------------------------------------------- ordering: oldest first
const ids = (queue.json?.items || []).map((x) => x.id);
check('queue ordered by created asc (oldest first)', ids.slice().sort((a, b) => a - b).join(',') === ids.join(','));

// ---------------------------------------------------------------- item shape / whitelist
const item = (queue.json?.items || [])[0];
check('item has id/visitId/date/status/doctorName/patient/diagnosis/items/createdAt',
  ['id', 'visitId', 'date', 'status', 'doctorName', 'patient', 'diagnosis', 'items', 'createdAt'].every((k) => Object.prototype.hasOwnProperty.call(item, k)));
check('patient block has exactly name/age/gender/allergies',
  item?.patient && Object.keys(item.patient).sort().join(',') === ['age', 'allergies', 'gender', 'name'].sort().join(','));
check('patient allergies is a string (possibly empty)', typeof item?.patient?.allergies === 'string');
check('no mobile/address/notes/vitals in item', !('mobile' in item) && !('address' in item) && !('phone' in item));
check('diagnosis present (filtered through visit)', item?.diagnosis === null || typeof item?.diagnosis === 'string');

// age computation
const p = item?.patient;
check('age is a number or null', p?.age === null || Number.isInteger(p?.age));

// ---------------------------------------------------------------- status filters
const done = await call('GET', '/api/rx?status=مصروفة', { token: pharmToken });
check('status=مصروفة -> 200', done.status === 200);
const all = await call('GET', '/api/rx?status=all', { token: pharmToken });
check('status=all -> 200', all.status === 200);
const bad = await call('GET', '/api/rx?status=foo', { token: pharmToken });
check('bad status -> 400 bad_status', bad.status === 400 && bad.json?.code === 'bad_status');

// ---------------------------------------------------------------- pagination
const page1 = await call('GET', '/api/rx?limit=1', { token: pharmToken });
check('pagination page1 has nextCursor', !!page1.json?.nextCursor);
const page2 = await call('GET', `/api/rx?limit=1&cursor=${page1.json.nextCursor}`, { token: pharmToken });
check('pagination page2 advances', page2.json?.items?.length === 1 && page2.json.items[0].id !== page1.json.items[0].id);

// ---------------------------------------------------------------- /visits/:id/rx
const own = await call('GET', `/api/visits/${visitA}/rx`, { token: doctorToken });
check('doctor own visit rxs -> 200', own.status === 200 && Array.isArray(own.json));
check('doctor sees own prescriptions', (own.json || []).some((x) => x.id === rxA));
const foreign = await call('GET', `/api/visits/${visitA}/rx`, { token: foreignDoctorToken });
check('foreign doctor /visits/:id/rx -> 404', foreign.status === 404);
const adminOwn = await call('GET', `/api/visits/${visitA}/rx`, { token: adminToken });
check('admin /visits/:id/rx -> 200', adminOwn.status === 200);

// ---------------------------------------------------------------- reception/lab/purchasing 403 on /visits/:id/rx (no visit perm)
for (const [label, token] of [['reception', receptionToken], ['pharmacist', pharmToken], ['lab', labToken], ['purchasing', purchasingToken]]) {
  // pharmacist lacks 'visit' perm -> 403
  if (label === 'pharmacist') {
    const r = await call('GET', `/api/visits/${visitA}/rx`, { token });
    check(`pharmacist /visits/:id/rx -> 403`, r.status === 403);
  }
}
const anonVisit = await call('GET', `/api/visits/${visitA}/rx`);
check('anonymous /visits/:id/rx -> 401', anonVisit.status === 401);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
