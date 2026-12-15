// Step 1a: doctor clinical fields on visits (save, read-back, scoping, field hiding,
// optimistic concurrency, validation). This file is additive; existing tests are untouched.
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

const CLINICAL_KEYS = ['diagnosis', 'complaint', 'history', 'vitals', 'clinicalNotes', 'followUp'];
const NEW_CLINICAL_KEYS = ['complaint', 'history', 'vitals', 'clinicalNotes', 'followUp'];
// Diagnosis is intentionally visible to pharmacists for the rx queue (existing behavior).
const PHARMACIST_HIDDEN_KEYS = [...NEW_CLINICAL_KEYS, 'notes'];
const LAB_HIDDEN_KEYS = [...CLINICAL_KEYS, 'notes'];
const stamp = Date.now();
const hash = bcrypt.hashSync('Clinical#1234', 10);

const admin = await login('admin', 'ChangeMe!123');
const reception = await login('reception', 'Reception#123');
const owner = await login('doctor', 'Demo#12345');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const ownerDoctorId = doctorRow.rows[0].doctor_id;
if (!ownerDoctorId) throw new Error('seeded doctor user has no doctor_id');

const otherRow = await dbQuery(
  `SELECT id FROM doctors WHERE id <> $1 ORDER BY id LIMIT 1`,
  [ownerDoctorId],
);
if (!otherRow.rows[0]) throw new Error('need a second seeded doctor for scoping test');
const otherDoctorId = otherRow.rows[0].id;

const otherUser = `clinical_other_${stamp}`;
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id)
   VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`,
  [otherUser, hash, otherDoctorId],
);
const otherToken = await login(otherUser, 'Clinical#1234');

for (const [uname, role] of [
  [`clinical_pharm_${stamp}`, 'pharmacist'],
  [`clinical_lab_${stamp}`, 'lab'],
]) {
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active)
     VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [uname, hash, role],
  );
}
const pharmacist = await login(`clinical_pharm_${stamp}`, 'Clinical#1234');
const lab = await login(`clinical_lab_${stamp}`, 'Clinical#1234');

// Fixtures: patient + appointment belonging to the owning doctor.
const patient = await call('POST', '/api/patients', {
  token: reception,
  body: { name: `Clinical Patient ${stamp}`, phone: `050${String(stamp).slice(-7)}`, birth: '1990-05-06' },
});
check('patient fixture created', patient.status === 201, `got ${patient.status}`);
const appointment = await call('POST', '/api/appointments', {
  token: reception,
  body: { doctorId: ownerDoctorId, patientId: patient.json.id, date: nextWorkday(20), time: '10:30' },
});
check('appointment fixture created', appointment.status === 201, `got ${appointment.status} ${JSON.stringify(appointment.json)}`);
const visit = await call('POST', `/api/visits/start/${appointment.json.id}`, { token: owner });
check('visit fixture started', visit.status === 201, `got ${visit.status} ${JSON.stringify(visit.json)}`);
const visitId = visit.json.id;

const before = await call('GET', `/api/visits/${visitId}`, { token: owner });
check('owner reads initial visit', before.status === 200, `got ${before.status}`);
const initialVersion = before.json.version ?? 1;

// Happy path: owning doctor saves every clinical field and reads it back.
const body = {
  version: initialVersion,
  complaint: 'ألم في الصدر',
  history: 'مراجعة سابقة',
  vitals: { bp: '120/80', pulse: '72', temp: '36.8', spo2: '98' },
  diagnosis: 'تشخيص تجريبي',
  notes: 'ملاحظات الطبيب',
  followUp: nextWorkday(3),
};
const patched = await call('PATCH', `/api/visits/${visitId}`, { token: owner, body });
check('owner PATCH clinical fields -> 200', patched.status === 200, `got ${patched.status} ${JSON.stringify(patched.json)}`);
for (const key of CLINICAL_KEYS) {
  check(`PATCH response contains ${key}`, Object.prototype.hasOwnProperty.call(patched.json, key));
}
check('PATCH response complaint persisted', patched.json.complaint === body.complaint);
check('PATCH response diagnosis persisted', patched.json.diagnosis === body.diagnosis);
check('PATCH response vitals persisted', patched.json.vitals?.bp === body.vitals.bp);
check('PATCH response followUp persisted', patched.json.followUp === body.followUp);
check('PATCH bumps version', patched.json.version === initialVersion + 1);

const read = await call('GET', `/api/visits/${visitId}`, { token: owner });
check('owner GET after patch -> 200', read.status === 200, `got ${read.status}`);
check('GET history persisted', read.json.history === body.history);
check('GET clinicalNotes persisted (frontend `notes` alias)', read.json.clinicalNotes === body.notes);
check('GET vitals persisted', read.json.vitals?.pulse === body.vitals.pulse);

// Doctor scoping: a doctor who does not own the visit gets 404 on both read and write.
const foreignGet = await call('GET', `/api/visits/${visitId}`, { token: otherToken });
check('other doctor GET visit -> 404', foreignGet.status === 404, `got ${foreignGet.status}`);
const foreignPatch = await call('PATCH', `/api/visits/${visitId}`, {
  token: otherToken,
  body: { version: patched.json.version, notes: 'should not write' },
});
check('other doctor PATCH visit -> 404', foreignPatch.status === 404, `got ${foreignPatch.status}`);
const unchanged = await call('GET', `/api/visits/${visitId}`, { token: owner });
check('foreign write did not change clinicalNotes', unchanged.json.clinicalNotes === body.notes);

// Field hiding: no non-clinical role receives the clinical fields.
const receptionGet = await call('GET', `/api/visits/${visitId}`, { token: reception });
check('reception GET visit -> 403 (no visit.view)', receptionGet.status === 403, `got ${receptionGet.status}`);
for (const [role, token, hidden] of [
  ['pharmacist', pharmacist, PHARMACIST_HIDDEN_KEYS],
  ['lab', lab, LAB_HIDDEN_KEYS],
]) {
  const r = await call('GET', `/api/visits/${visitId}`, { token });
  check(`${role} GET visit -> 200`, r.status === 200, `got ${r.status}`);
  for (const key of hidden) {
    check(`${role} cannot see ${key}`, Object.prototype.hasOwnProperty.call(r.json, key) === false);
  }
}

// Optimistic concurrency: stale version must fail with 409 + current.
const stale = await call('PATCH', `/api/visits/${visitId}`, {
  token: owner,
  body: { version: initialVersion, notes: 'stale write' },
});
check('stale version -> 409', stale.status === 409, `got ${stale.status}`);
check('stale error code', stale.json?.code === 'stale', JSON.stringify(stale.json));
check('stale error carries current version', stale.json?.current?.version === patched.json.version);
const afterStale = await call('GET', `/api/visits/${visitId}`, { token: owner });
check('stale write did not change clinicalNotes', afterStale.json.clinicalNotes === body.notes);

// Validation: bad types/values are rejected without changing the row.
const badVital = await call('PATCH', `/api/visits/${visitId}`, {
  token: owner,
  body: { version: patched.json.version, vitals: { unknown: 'x' } },
});
check('unknown vital -> 400', badVital.status === 400, `got ${badVital.status}`);
check('validation error code', badVital.json?.code === 'validation_failed', JSON.stringify(badVital.json));
const badDate = await call('PATCH', `/api/visits/${visitId}`, {
  token: owner,
  body: { version: patched.json.version, followUp: '2026-02-30' },
});
check('invalid follow-up date -> 400', badDate.status === 400, `got ${badDate.status}`);
const badLength = await call('PATCH', `/api/visits/${visitId}`, {
  token: owner,
  body: { version: patched.json.version, complaint: 'x'.repeat(5000) },
});
check('too-long complaint -> 400', badLength.status === 400, `got ${badLength.status}`);
const afterInvalid = await call('GET', `/api/visits/${visitId}`, { token: owner });
check('invalid writes did not change clinicalNotes', afterInvalid.json.clinicalNotes === body.notes);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
