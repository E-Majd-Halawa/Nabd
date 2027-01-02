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
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'pharmacist', 0, true) ON CONFLICT (username) DO NOTHING`, ['i_pharm', hash]);
const pharmToken = await login('i_pharm', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(30);

async function mkPatient(name, allergies = '') {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `055${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01', allergies } });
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
let medSeq = 0;
async function mkMedicine(name, allergyKeys = '') {
  medSeq += 1;
  const r = await call('POST', '/api/medicines', { token: pharmToken, body: { name: `${name}-${stamp}-${medSeq}`, strength: '500mg', form: 'tablet', price: 2.5, minStock: 0, allergyKeys } });
  if (r.status !== 201) throw new Error(`med: ${JSON.stringify(r.json)}`);
  await call('POST', `/api/medicines/${r.json.id}/batches`, { token: pharmToken, body: { lot: `I-${stamp}`, expiry: '2030-01-01', qty: 10 } });
  return r.json;
}

// ---------------------------------------------------------------- severe interaction blocking
const patientS = await mkPatient('Sev');
const visitS = await mkVisit(patientS);
const medIbu = await mkMedicine('ibuprofen');
const medWar = await mkMedicine('warfarin');
const rxSev = await call('POST', `/api/visits/${visitS}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medIbu.id, units: 1, freq: 1, days: 1 }, { medicineId: medWar.id, units: 1, freq: 1, days: 1 }] },
});
check('severe interaction without confirm -> 409 interaction_confirm_required', rxSev.status === 409 && rxSev.json?.code === 'interaction_confirm_required');
check('interactions detail returned', Array.isArray(rxSev.json?.details?.interactions) && rxSev.json.details.interactions.length >= 1);
check('nothing saved on severe conflict', (await dbQuery(`SELECT count(*)::int AS n FROM prescriptions WHERE visit_id = $1`, [visitS])).rows[0].n === 0);

const rxSevOk = await call('POST', `/api/visits/${visitS}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medIbu.id, units: 1, freq: 1, days: 1 }, { medicineId: medWar.id, units: 1, freq: 1, days: 1 }], confirmInteraction: true },
});
check('severe with confirmInteraction -> 201', rxSevOk.status === 201);
check('interactions returned in response', Array.isArray(rxSevOk.json?.interactions) && rxSevOk.json.interactions.length >= 1);
check('interaction severity severe', rxSevOk.json?.interactions?.some((x) => x.severity === 'severe'));

// ---------------------------------------------------------------- warn info pass-through
const patientW = await mkPatient('Warn');
const visitW = await mkVisit(patientW);
const medNsaid = await mkMedicine('ibuprofen');
const medAcei = await mkMedicine('lisinopril');
const rxWarn = await call('POST', `/api/visits/${visitW}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medNsaid.id, units: 1, freq: 1, days: 1 }, { medicineId: medAcei.id, units: 1, freq: 1, days: 1 }] },
});
check('warn interaction -> 201 (informational)', rxWarn.status === 201);
check('interactions returned (warn)', Array.isArray(rxWarn.json?.interactions) && rxWarn.json.interactions.length >= 1);

// ---------------------------------------------------------------- composed allergy + severe
const patientC = await mkPatient('Composed', 'penicillin');
const visitC = await mkVisit(patientC);
const medAllergy = await mkMedicine('penicillin-med', 'penicillin');
const medWar2 = await mkMedicine('warfarin2');
// medicine whose name group matches severe pair with warfarin? use ibuprofen-like: need a severe pair. Use ibuprofen + warfarin again but allergy on ibuprofen med.
const medIbu2 = await mkMedicine('ibuprofen2', 'penicillin');
const rxComp = await call('POST', `/api/visits/${visitC}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medIbu2.id, units: 1, freq: 1, days: 1 }, { medicineId: medWar2.id, units: 1, freq: 1, days: 1 }] },
});
check('composed: allergy+severe without confirms -> 409', rxComp.status === 409);
// confirm only allergy -> still 409 interaction
const rxComp2 = await call('POST', `/api/visits/${visitC}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medIbu2.id, units: 1, freq: 1, days: 1 }, { medicineId: medWar2.id, units: 1, freq: 1, days: 1 }], confirmAllergy: true },
});
check('composed: allergy confirmed, interaction not -> 409 interaction_confirm_required', rxComp2.status === 409 && rxComp2.json?.code === 'interaction_confirm_required');
// confirm both -> 201
const rxComp3 = await call('POST', `/api/visits/${visitC}/rx`, {
  token: doctorToken,
  body: { items: [{ medicineId: medIbu2.id, units: 1, freq: 1, days: 1 }, { medicineId: medWar2.id, units: 1, freq: 1, days: 1 }], confirmAllergy: true, confirmInteraction: true },
});
check('composed: both confirmed -> 201', rxComp3.status === 201);

// ---------------------------------------------------------------- admin CRUD on /interactions
const created = await call('POST', '/api/interactions', { token: adminToken, body: { keyA: 'foo', keyB: 'bar', severity: 'severe', note: 'custom' } });
check('admin create interaction -> 201', created.status === 201);
const list = await call('GET', '/api/interactions', { token: adminToken });
check('admin list interactions -> 200', list.status === 200);
const upd = await call('PATCH', `/api/interactions/${created.json.id}`, { token: adminToken, body: { note: 'updated' } });
check('admin patch interaction -> 200', upd.status === 200);
const del = await call('DELETE', `/api/interactions/${created.json.id}`, { token: adminToken });
check('admin delete interaction -> 200', del.status === 200);

// ---------------------------------------------------------------- role negatives on /interactions
for (const [label, token] of [['reception', receptionToken], ['doctor', doctorToken], ['pharmacist', pharmToken]]) {
  const r = await call('POST', '/api/interactions', { token, body: { keyA: 'x', keyB: 'y', severity: 'warn' } });
  check(`${label} create interaction -> 403`, r.status === 403);
  const lst = await call('GET', '/api/interactions', { token });
  // GET is @Perm('medicines') -> pharmacist has it; doctor/reception do not
  // Doctor reads the medicines catalog (prescribing), so interaction list is readable; writes stay manage-only.
  if (label === 'pharmacist' || label === 'doctor') check(`${label} list interactions -> 200`, lst.status === 200);
  else check(`${label} list interactions -> 403`, lst.status === 403);
}
const anonList = await call('GET', '/api/interactions');
check('anonymous list -> 401', anonList.status === 401);

// ---------------------------------------------------------------- interactions exposed via GET /interactions is medicines perm
const pharmList = await call('GET', '/api/interactions', { token: pharmToken });
check('pharmacist GET /interactions -> 200', pharmList.status === 200);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
