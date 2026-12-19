// Step 1b: GET /api/visits collection endpoint — permissions, doctor scoping,
// field hiding, derived appointment date, filters, ordering and limit/total.
// Additive only; existing tests are untouched.
import bcrypt from 'bcryptjs';
import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';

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

const RUN = 'جارٍ';
const DONE = 'مكتمل';
// Must mirror src/entities/clinical.entities.ts VISIT_STATUS and frontend flow.js VISIT_ST.
const CLINICAL_KEYS = ['diagnosis', 'complaint', 'history', 'vitals', 'clinicalNotes'];
const stamp = Date.now();
const hash = bcrypt.hashSync('List#12345', 10);

const admin = await login('admin', 'ChangeMe!123');
const reception = await login('reception', 'Reception#123');
const owner = await login('doctor', 'Demo#12345');
async function roleToken(role, suffix) {
  const username = `visit_list_${suffix}_${stamp}`;
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active)
     VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [username, hash, role],
  );
  return login(username, 'List#12345');
}
const pharmacist = await roleToken('pharmacist', 'pharm');
const lab = await roleToken('lab', 'lab');
const purchasing = await roleToken('purchasing', 'purch');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const ownerDoctorId = doctorRow.rows[0].doctor_id;
if (!ownerDoctorId) throw new Error('seeded doctor user has no doctor_id');
const otherRow = await dbQuery(
  `SELECT id FROM doctors WHERE id <> $1 ORDER BY id LIMIT 1`,
  [ownerDoctorId],
);
const otherDoctorId = otherRow.rows[0]?.id;
if (!otherDoctorId) throw new Error('need a second seeded doctor for scoping test');
const otherUser = `visit_list_other_${stamp}`;
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id)
   VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`,
  [otherUser, hash, otherDoctorId],
);
const otherToken = await login(otherUser, 'List#12345');

const patient = await call('POST', '/api/patients', {
  token: reception,
  body: { name: `Visit List ${stamp}`, phone: `050${String(stamp).slice(-7)}`, birth: '1990-05-06' },
});
if (patient.status !== 201) throw new Error(`patient fixture failed: ${JSON.stringify(patient.json)}`);
const patientId = patient.json.id;
const otherPatient = await call('POST', '/api/patients', {
  token: reception,
  body: { name: `Visit List Other ${stamp}`, phone: `051${String(stamp).slice(-7)}`, birth: '1985-04-03' },
});
if (otherPatient.status !== 201) throw new Error(`other patient fixture failed: ${JSON.stringify(otherPatient.json)}`);
const otherPatientId = otherPatient.json.id;

async function makeVisit(token, doctorId, dayOffset, time, visitPatientId = patientId) {
  const appt = await call('POST', '/api/appointments', {
    token: reception,
    body: { doctorId, patientId: visitPatientId, date: nextWorkday(dayOffset), time },
  });
  if (appt.status !== 201) throw new Error(`appointment fixture failed: ${JSON.stringify(appt.json)}`);
  const visit = await call('POST', `/api/visits/start/${appt.json.id}`, { token });
  if (visit.status !== 201) throw new Error(`visit fixture failed: ${JSON.stringify(visit.json)}`);
  return { apptId: appt.json.id, apptDate: appt.json.date, visitId: visit.json.id };
}

const a = await makeVisit(owner, ownerDoctorId, 20, '09:30');
const b = await makeVisit(owner, ownerDoctorId, 21, '09:30');
const c = await makeVisit(otherToken, otherDoctorId, 22, '09:30', otherPatientId);

const before = await call('GET', `/api/visits/${a.visitId}`, { token: owner });
const followUp = nextWorkday(3);
const patched = await call('PATCH', `/api/visits/${a.visitId}`, {
  token: owner,
  body: {
    version: before.json.version,
    complaint: 'ألم في البطن',
    history: 'مراجعة سابقة',
    vitals: { bp: '120/80' },
    diagnosis: 'تشخيص القائمة',
    clinicalNotes: 'ملاحظات القائمة',
    followUp,
  },
});
if (patched.status !== 200) throw new Error(`patch fixture failed: ${JSON.stringify(patched.json)}`);
const finished = await call('POST', `/api/visits/${b.visitId}/finish`, { token: owner });
if (finished.status < 200 || finished.status >= 300) throw new Error(`finish fixture failed: ${JSON.stringify(finished.json)}`);

// Happy path: admin gets the collection envelope, status strings and derived date.
const list = await call('GET', '/api/visits', { token: admin });
check('admin list -> 200', list.status === 200, `got ${list.status}`);
check('list envelope has items/total/limit', Array.isArray(list.json?.items) && typeof list.json?.total === 'number' && typeof list.json?.limit === 'number');
const rowA = list.json.items.find((v) => v.id === a.visitId);
check('admin sees derived appointment date', rowA?.date === a.apptDate, JSON.stringify(rowA?.date));
check('visit status RUN matches frontend/entity', rowA?.status === RUN, JSON.stringify(rowA?.status));
check('visit status DONE matches frontend/entity', list.json.items.find((v) => v.id === b.visitId)?.status === DONE);
const ids = list.json.items.map((v) => v.id);
check('newest first by id', ids.every((id, i) => i === 0 || ids[i - 1] >= id), JSON.stringify(ids));

// Doctor scoping is forced even when another doctorId is requested.
const mine = await call('GET', '/api/visits', { token: owner });
check('doctor list -> 200', mine.status === 200, `got ${mine.status}`);
const mineIds = mine.json.items.map((v) => v.id);
check('doctor sees own visits', mineIds.includes(a.visitId) && mineIds.includes(b.visitId), JSON.stringify(mineIds));
check('doctor never sees another doctor visit', !mineIds.includes(c.visitId));
const forced = await call('GET', `/api/visits?doctorId=${otherDoctorId}`, { token: owner });
check('doctorId filter cannot escape scoping', !forced.json.items.some((v) => v.id === c.visitId));
const ownerDbTotal = await dbQuery(`SELECT count(*)::int AS c FROM visits WHERE doctor_id = $1`, [ownerDoctorId]);
const otherMine = await call('GET', '/api/visits', { token: otherToken });
const otherDbTotal = await dbQuery(`SELECT count(*)::int AS c FROM visits WHERE doctor_id = $1`, [otherDoctorId]);
check(
  'doctor total never counts another doctor visits',
  mine.json.total === ownerDbTotal.rows[0].c &&
    otherMine.status === 200 &&
    otherMine.json.total === otherDbTotal.rows[0].c &&
    mine.json.total < list.json.total &&
    !otherMine.json.items.some((v) => v.id === a.visitId) &&
    otherMine.json.items.some((v) => v.id === c.visitId),
  JSON.stringify({
    ownerTotal: mine.json.total,
    expectedOwnerTotal: ownerDbTotal.rows[0].c,
    otherTotal: otherMine.json.total,
    expectedOtherTotal: otherDbTotal.rows[0].c,
    adminTotal: list.json.total,
  }),
);

// Reception gets follow-up metadata, never clinical fields.
const frontDesk = await call('GET', `/api/visits?apptId=${a.apptId}`, { token: reception });
check('reception list -> 200', frontDesk.status === 200, `got ${frontDesk.status}`);
check('reception sees followUp/status/startedAt/date', frontDesk.json.items[0]?.followUp === followUp && frontDesk.json.items[0]?.status === RUN && !!frontDesk.json.items[0]?.startedAt && frontDesk.json.items[0]?.date === a.apptDate, JSON.stringify(frontDesk.json.items[0]));
check('reception never sees clinical fields', CLINICAL_KEYS.every((k) => !(k in (frontDesk.json.items[0] || {}))), JSON.stringify(Object.keys(frontDesk.json.items[0] || {})));
check('reception never sees legacy notes key', !('notes' in (frontDesk.json.items[0] || {})));

// Roles without visit.list and anonymous callers are rejected.
for (const [name, token] of [['pharmacist', pharmacist], ['lab', lab], ['purchasing', purchasing]]) {
  const res = await call('GET', '/api/visits', { token });
  check(`${name} list -> 403`, res.status === 403, `got ${res.status}`);
}
const anonymous = await call('GET', '/api/visits');
check('anonymous list -> 401', anonymous.status === 401, `got ${anonymous.status}`);

// Filters and validation.
const byAppt = await call('GET', `/api/visits?apptId=${b.apptId}`, { token: admin });
check('apptId filter exact', byAppt.json.items.length === 1 && byAppt.json.items[0].id === b.visitId);
const byPatient = await call('GET', `/api/visits?patientId=${patientId}`, { token: admin });
check('patientId filter returns both fixtures', byPatient.json.items.some((v) => v.id === a.visitId) && byPatient.json.items.some((v) => v.id === b.visitId));
const byStatus = await call('GET', `/api/visits?patientId=${patientId}&status=${encodeURIComponent(DONE)}`, { token: admin });
check('status filter exact', byStatus.json.items.length === 1 && byStatus.json.items[0].id === b.visitId);
const byDate = await call('GET', `/api/visits?date=${a.apptDate}`, { token: admin });
check('date filter exact', byDate.json.items.some((v) => v.id === a.visitId) && !byDate.json.items.some((v) => v.id === b.visitId));
const badStatus = await call('GET', '/api/visits?status=bogus', { token: admin });
check('invalid status -> 400 validation_failed', badStatus.status === 400 && badStatus.json?.code === 'validation_failed', JSON.stringify(badStatus.json));

// Total is computed before the limit; limit is clamped.
const cut = await call('GET', `/api/visits?patientId=${patientId}&limit=1`, { token: admin });
check('limit=1 returns one row but total=2', cut.json.items.length === 1 && cut.json.total === 2 && cut.json.limit === 1, JSON.stringify(cut.json));
const clamped = await call('GET', '/api/visits?limit=9999', { token: admin });
check('limit clamped to 500', clamped.json.limit === 500 && clamped.json.items.length <= 500);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
