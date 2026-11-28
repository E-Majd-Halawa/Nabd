import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';
import { spawnSync } from 'node:child_process';

function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = canon(v[k]);
    return out;
  }
  return v;
}
const sameJson = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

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
for (const [uname, role] of [['d_pharm', 'pharmacist'], ['d_lab', 'lab'], ['d_purchasing', 'purchasing']]) {
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [uname, hash, role],
  );
}
const pharmToken = await login('d_pharm', 'Role#1234');
const labToken = await login('d_lab', 'Role#1234');
const purchasingToken = await login('d_purchasing', 'Role#1234');

const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

const DATE = nextWorkday(26);

async function mkPatient(name, allergies = '') {
  const r = await call('POST', '/api/patients', { token: receptionToken, body: { name: `${name}-${stamp}`, phone: `052${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`, birth: '1990-01-01', allergies } });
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
async function mkVisit(patientId, time) {
  const t = time || nextTime();
  const appt = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId, patientId, date: DATE, time: t } });
  if (appt.status !== 201) throw new Error(`appt: ${JSON.stringify(appt.json)}`);
  const v = await call('POST', `/api/visits/start/${appt.json.id}`, { token: doctorToken });
  if (v.status !== 201) throw new Error(`visit: ${JSON.stringify(v.json)}`);
  return v.json.id;
}
async function mkMedicine(name, minStock = 0, allergyKeys = '') {
  const r = await call('POST', '/api/medicines', { token: pharmToken, body: { name: `${name}-${stamp}`, strength: '500mg', form: 'tablet', price: 2.5, minStock, allergyKeys } });
  if (r.status !== 201) throw new Error(`med: ${JSON.stringify(r.json)}`);
  return r.json.id;
}
async function receive(medicineId, qty, expiry = '2030-01-01', lot = `L-${stamp}`) {
  const r = await call('POST', `/api/medicines/${medicineId}/batches`, { token: pharmToken, body: { lot: `${lot}-${medicineId}`, expiry, qty } });
  if (r.status !== 201) throw new Error(`batch: ${JSON.stringify(r.json)}`);
  return r.json.batch.id;
}
async function mkRx(visitId, medicineId, units = 1, freq = 1, days = 2) {
  const r = await call('POST', `/api/visits/${visitId}/rx`, { token: doctorToken, body: { items: [{ medicineId, units, freq, days }], confirmAllergy: true } });
  if (r.status !== 201) throw new Error(`rx: ${JSON.stringify(r.json)}`);
  return r.json.id;
}

// ---------------------------------------------------------------- happy path (partial then completion)
const patientH = await mkPatient('Happy', '');
const visitH = await mkVisit(patientH);
const medH = await mkMedicine('HappyMed');
await receive(medH, 10);
const rxH = await mkRx(visitH, medH, 2, 1, 2); // qty = 4

const disp1 = await call('POST', `/api/rx/${rxH}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}happy1` },
  body: { items: [{ medicineId: medH, qty: 2 }] },
});
check('happy dispense partial -> 200', disp1.status === 200);
check('rx status after partial = مصروفة جزئياً', disp1.json?.status === 'مصروفة جزئياً');
check('item dispensed = 2', disp1.json?.items?.[0]?.dispensed === 2);
check('item batches recorded', Array.isArray(disp1.json?.items?.[0]?.batches) && disp1.json.items[0].batches.length >= 1);

const disp2 = await call('POST', `/api/rx/${rxH}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}happy2` },
  body: { items: [{ medicineId: medH, qty: 2 }] },
});
check('complete dispense -> 200', disp2.status === 200);
check('rx status after complete = مصروفة', disp2.json?.status === 'مصروفة');

// stock reduced
const medAfter = await call('GET', `/api/medicines?q=${encodeURIComponent(`HappyMed-${stamp}`)}`, { token: pharmToken });
check('stock after full dispense = 6', medAfter.json?.items?.[0]?.stock === 6);

// movement written
const movs = await call('GET', `/api/medicines/${medH}/movements`, { token: pharmToken });
check('dispense movements written', (movs.json?.items || []).some((m) => m.kind === 'dispense'));

// ---------------------------------------------------------------- expired batch skipped
const patientE = await mkPatient('Expired', '');
const visitE = await mkVisit(patientE);
const medE = await mkMedicine('ExpiredMed');
// insert an expired batch directly (API rejects past expiry) + a valid batch
await dbQuery(`INSERT INTO med_batches (medicine_id, lot, expiry, qty, note) VALUES ($1, $2, $3, 5, NULL)`, [medE, `OLD-${stamp}`, '2020-01-01']);
await dbQuery(`UPDATE medicines SET stock = stock + 5 WHERE id = $1`, [medE]);
await receive(medE, 10, '2030-01-01', `V-${stamp}`);
const rxE = await mkRx(visitE, medE, 1, 1, 3); // qty 3
const dispE = await call('POST', `/api/rx/${rxE}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}exp` },
  body: { items: [{ medicineId: medE, qty: 3 }] },
});
check('dispense skips expired batch -> 200', dispE.status === 200);
const batchesE = await call('GET', `/api/medicines/${medE}/batches`, { token: pharmToken });
const expiredBatch = batchesE.json?.find((b) => b.lot === `OLD-${stamp}-${medE}`) || batchesE.json?.find((b) => b.expiry === '2020-01-01');
check('expired batch untouched (qty 5)', expiredBatch?.qty === 5);

// ---------------------------------------------------------------- insufficient stock -> 409, nothing changes
const patientI = await mkPatient('Insuf', '');
const visitI = await mkVisit(patientI);
const medI = await mkMedicine('InsufMed');
await receive(medI, 2);
const rxI = await mkRx(visitI, medI, 1, 1, 5); // qty 5, only 2 available
// snapshot before
const beforeBatches = await dbQuery(`SELECT id, qty FROM med_batches WHERE medicine_id = $1 ORDER BY id`, [medI]);
const beforeStock = await dbQuery(`SELECT stock FROM medicines WHERE id = $1`, [medI]);
const beforeMovs = await dbQuery(`SELECT count(*)::int AS n FROM stock_movements WHERE medicine_id = $1`, [medI]);
const dispI = await call('POST', `/api/rx/${rxI}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}insuf` },
  body: { items: [{ medicineId: medI, qty: 5 }] },
});
check('insufficient stock -> 409 insufficient_stock', dispI.status === 409 && dispI.json?.code === 'insufficient_stock');
check('insufficient details', dispI.json?.details?.medicineId === medI && dispI.json?.details?.available === 2 && dispI.json?.details?.requested === 5);
const afterBatches = await dbQuery(`SELECT id, qty FROM med_batches WHERE medicine_id = $1 ORDER BY id`, [medI]);
const afterStock = await dbQuery(`SELECT stock FROM medicines WHERE id = $1`, [medI]);
const afterMovs = await dbQuery(`SELECT count(*)::int AS n FROM stock_movements WHERE medicine_id = $1`, [medI]);
check('batch qty byte-identical after failure', JSON.stringify(afterBatches.rows) === JSON.stringify(beforeBatches.rows));
check('stock byte-identical after failure', JSON.stringify(afterStock.rows) === JSON.stringify(beforeStock.rows));
check('movements count unchanged after failure', afterMovs.rows[0].n === beforeMovs.rows[0].n);

// ---------------------------------------------------------------- allergy flow
const patientA = await mkPatient('Allergy', 'penicillin');
const visitA = await mkVisit(patientA);
const medA = await mkMedicine('AllergyMed', 0, 'penicillin');
await receive(medA, 10);
const rxA = await mkRx(visitA, medA, 1, 1, 1);
const allergyTry = await call('POST', `/api/rx/${rxA}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}allergy1` },
  body: { items: [{ medicineId: medA, qty: 1 }] },
});
check('allergy without confirm -> 409 allergy_confirm_required', allergyTry.status === 409 && allergyTry.json?.code === 'allergy_confirm_required');
check('allergy hits detail', allergyTry.json?.details?.hits?.some((h) => h.medicineId === medA));
const allergyOk = await call('POST', `/api/rx/${rxA}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}allergy2` },
  body: { items: [{ medicineId: medA, qty: 1 }], confirmAllergy: true },
});
check('allergy with confirm -> 200', allergyOk.status === 200);

// ---------------------------------------------------------------- closed invoice untouched
const patientC = await mkPatient('ClosedInv', '');
const visitC = await mkVisit(patientC);
const medC = await mkMedicine('ClosedMed');
await receive(medC, 10);
const rxC = await mkRx(visitC, medC, 1, 1, 1);
// close the invoice
const invBefore = await dbQuery(`SELECT id, situation, total, version FROM invoices WHERE visit_id = $1`, [visitC]);
const invId = invBefore.rows[0].id;
await dbQuery(`UPDATE invoices SET situation = 'مغلقة' WHERE id = $1`, [invId]);
const totalBefore = invBefore.rows[0].total;
const versionBefore = invBefore.rows[0].version;
const dispC = await call('POST', `/api/rx/${rxC}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}closed` },
  body: { items: [{ medicineId: medC, qty: 1 }], confirmAllergy: true },
});
check('dispense on closed invoice still dispenses', dispC.status === 200);
const invAfter = await dbQuery(`SELECT situation, total, version FROM invoices WHERE id = $1`, [invId]);
check('closed invoice situation unchanged', invAfter.rows[0].situation === 'مغلقة');
check('closed invoice total unchanged', String(invAfter.rows[0].total) === String(totalBefore));
check('closed invoice version unchanged', invAfter.rows[0].version === versionBefore);

// ---------------------------------------------------------------- open invoice updated
const patientO = await mkPatient('OpenInv', '');
const visitO = await mkVisit(patientO);
const medO = await mkMedicine('OpenMed');
await receive(medO, 10);
const rxO = await mkRx(visitO, medO, 1, 1, 2); // qty 2
const dispO = await call('POST', `/api/rx/${rxO}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}open` },
  body: { items: [{ medicineId: medO, qty: 2 }], confirmAllergy: true },
});
check('open invoice dispense -> 200', dispO.status === 200);
const invO = await dbQuery(`SELECT id, sum, net, total, version FROM invoices WHERE visit_id = $1`, [visitO]);
check('open invoice sum reflects rx', Number(invO.rows[0].sum) > 0);
check('open invoice lines created', (await dbQuery(`SELECT count(*)::int AS n FROM invoice_lines WHERE invoice_id = $1 AND src = 'rx'`, [invO.rows[0].id])).rows[0].n >= 1);

// ---------------------------------------------------------------- role negatives
for (const [label, token] of [
  ['reception', receptionToken],
  ['doctor', doctorToken],
  ['lab', (await (async () => { const r = await dbQuery(`SELECT 1`); return labToken; })())],
  ['purchasing', (await (async () => { return purchasingToken; })())],
]) {
  // ensure tokens exist
}
const pharmToken2 = pharmToken;
const rxNeg = await mkRx(await mkVisit(await mkPatient('Neg', '')), medH, 1, 1, 1);
for (const [label, token] of [
  ['reception', receptionToken],
  ['doctor', doctorToken],
  ['lab', labToken],
  ['purchasing', purchasingToken],
]) {
  const r = await call('POST', `/api/rx/${rxNeg}/dispense`, {
    token,
    headers: { 'Idempotency-Key': `disp${stamp}neg-${label}` },
    body: { items: [{ medicineId: medH, qty: 1 }] },
  });
  check(`${label} dispense -> 403`, r.status === 403);
}
const anonDisp = await call('POST', `/api/rx/${rxNeg}/dispense`, { body: { items: [{ medicineId: medH, qty: 1 }] } });
check('anonymous dispense -> 401', anonDisp.status === 401);
const noKey = await call('POST', `/api/rx/${rxNeg}/dispense`, { token: pharmToken, body: { items: [{ medicineId: medH, qty: 1 }] } });
check('missing Idempotency-Key -> 400', noKey.status === 400 && noKey.json?.code === 'bad_idempotency_key');

// ---------------------------------------------------------------- rx_not_dispensable: fully dispensed
const dispAgain = await call('POST', `/api/rx/${rxH}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}again` },
  body: { items: [{ medicineId: medH, qty: 1 }] },
});
check('dispensing a fully-dispensed rx -> 409 rx_not_dispensable', dispAgain.status === 409 && dispAgain.json?.code === 'rx_not_dispensable');

// cancelled rx -> 409
const patientX = await mkPatient('Cancel', '');
const visitX = await mkVisit(patientX);
const medX = await mkMedicine('CancelMed');
await receive(medX, 5);
const rxX = await mkRx(visitX, medX, 1, 1, 1);
await dbQuery(`UPDATE prescriptions SET status = 'ملغاة' WHERE id = $1`, [rxX]);
const dispX = await call('POST', `/api/rx/${rxX}/dispense`, {
  token: pharmToken,
  headers: { 'Idempotency-Key': `disp${stamp}cancel` },
  body: { items: [{ medicineId: medX, qty: 1 }], confirmAllergy: true },
});
check('cancelled rx dispense -> 409 rx_not_dispensable', dispX.status === 409 && dispX.json?.code === 'rx_not_dispensable');

// ---------------------------------------------------------------- idempotency replay
const patientK = await mkPatient('Idem', '');
const visitK = await mkVisit(patientK);
const medK = await mkMedicine('IdemMed');
await receive(medK, 10);
const rxK = await mkRx(visitK, medK, 1, 1, 1);
const key = `idem${stamp}disp`;
const first = await call('POST', `/api/rx/${rxK}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': key }, body: { items: [{ medicineId: medK, qty: 1 }], confirmAllergy: true } });
const second = await call('POST', `/api/rx/${rxK}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': key }, body: { items: [{ medicineId: medK, qty: 1 }], confirmAllergy: true } });
check('idempotent replay -> same status', second.status === first.status);
check('idempotent replay body identical', sameJson(second.json, first.json));
const movsK = await call('GET', `/api/medicines/${medK}/movements`, { token: pharmToken });
check('idempotent replay writes one movement', (movsK.json?.items || []).filter((m) => m.kind === 'dispense').length === 1);
const reuse = await call('POST', `/api/rx/${rxK}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': key }, body: { items: [{ medicineId: medK, qty: 99 }], confirmAllergy: true } });
check('same key different payload -> 422', reuse.status === 422 && reuse.json?.code === 'idempotency_key_reuse');

// ---------------------------------------------------------------- concurrency: 5 parallel identical requests, one key
const patientP = await mkPatient('Parallel', '');
const visitP = await mkVisit(patientP);
const medP = await mkMedicine('ParallelMed');
await receive(medP, 10);
const rxP = await mkRx(visitP, medP, 1, 1, 1);
const sharedKey = `shared${stamp}disp`;
const sharedBody = { items: [{ medicineId: medP, qty: 1 }], confirmAllergy: true };
const parallel = await Promise.all(Array.from({ length: 5 }, () => call('POST', `/api/rx/${rxP}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': sharedKey }, body: sharedBody })));
check('parallel same key: all 200', parallel.every((r) => r.status === 200));
check('parallel same key: identical bodies', parallel.every((r) => sameJson(r.json, parallel[0].json)));
const movsP = await call('GET', `/api/medicines/${medP}/movements`, { token: pharmToken });
check('parallel same key: one movement', (movsP.json?.items || []).filter((m) => m.kind === 'dispense').length === 1);

// ---------------------------------------------------------------- concurrency: two dispenses of the same rx -> one success
const patientS = await mkPatient('SameRx', '');
const visitS = await mkVisit(patientS);
const medS = await mkMedicine('SameRxMed');
await receive(medS, 10);
const rxS = await mkRx(visitS, medS, 1, 1, 2); // qty 2
const conc = await Promise.all([
  call('POST', `/api/rx/${rxS}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': `c1${stamp}` }, body: { items: [{ medicineId: medS, qty: 2 }], confirmAllergy: true } }),
  call('POST', `/api/rx/${rxS}/dispense`, { token: pharmToken, headers: { 'Idempotency-Key': `c2${stamp}` }, body: { items: [{ medicineId: medS, qty: 2 }], confirmAllergy: true } }),
]);
check('same-rx concurrency: exactly one 200', conc.filter((r) => r.status === 200).length === 1);

// ---------------------------------------------------------------- stock invariant script
const invariant = spawnSync(process.execPath, ['scripts/check-stock-invariant.mjs'], { cwd: process.cwd(), env: { ...process.env }, encoding: 'utf8' });
console.log('  INVARIANT:', (invariant.stdout || '').trim(), (invariant.stderr || '').trim());
check('check-stock-invariant.mjs exit 0', invariant.status === 0);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
