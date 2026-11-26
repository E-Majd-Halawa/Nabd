import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';
import { spawnSync } from 'node:child_process';

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) {
    console.log('  PASS:', label);
    passed += 1;
  } else {
    console.log('  FAIL:', label);
    failed += 1;
  }
}

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

for (const [uname, role] of [
  ['batches_pharm', 'pharmacist'],
  ['batches_lab', 'lab'],
  ['batches_purchasing', 'purchasing'],
]) {
  const h = bcrypt.hashSync('Role#1234', 10);
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active)
     VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [uname, h, role],
  );
}
const pharmToken = await login('batches_pharm', 'Role#1234');
const labToken = await login('batches_lab', 'Role#1234');
const purchasingToken = await login('batches_purchasing', 'Role#1234');

const EXP_A = nextWorkday(24);
const EXP_B = nextWorkday(25);
const stamp = Date.now();
let seq = 0;
const uniq = () => `Batch-${stamp}-${(seq += 1)}`;

async function createMed(name, extra = {}) {
  return call('POST', '/api/medicines', {
    token: pharmToken,
    body: { name, strength: '500mg', form: 'tablet', price: 1.25, minStock: 0, ...extra },
  });
}

async function receive(medId, body, token = pharmToken, key) {
  return call('POST', `/api/medicines/${medId}/batches`, {
    token,
    headers: key ? { 'Idempotency-Key': key } : undefined,
    body,
  });
}

// jsonb does not preserve key order, so compare JSON semantically.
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

// --- catalog guards (step 19 requirements re-checked where stock matters) ---
const med0 = await createMed(uniq());
check('create medicine -> 201', med0.status === 201);
const stockCreate = await createMed(uniq(), { stock: 99 });
check('create with stock -> 400', stockCreate.status === 400 && stockCreate.json?.code === 'validation_failed');
const stockPatch = await call('PATCH', `/api/medicines/${med0.json.id}`, { token: pharmToken, body: { stock: 5 } });
check('patch stock -> 400', stockPatch.status === 400 && stockPatch.json?.code === 'validation_failed');

// identity uniqueness: Arabic normalization variants and case
const arName = `أسبرين-${stamp}`;
const ar1 = await createMed(arName);
const ar2 = await createMed(arName.replace('أ', 'ا'));
check('Arabic alef variants share identity -> 409', ar1.status === 201 && ar2.status === 409 && ar2.json?.code === 'medicine_exists');
const case1 = await createMed(`Panadol-${stamp}`);
const case2 = await createMed(`panadol-${stamp}`);
check('case-insensitive identity -> 409', case1.status === 201 && case2.status === 409);

// concurrent duplicate creates -> exactly one 201, rest 409 (partial unique index)
const raceName = uniq();
const raceResults = await Promise.all(Array.from({ length: 10 }, () => createMed(raceName)));
check(
  'concurrent duplicate creates: one 201, nine 409',
  raceResults.filter((r) => r.status === 201).length === 1 && raceResults.filter((r) => r.status === 409).length === 9,
);

// --- happy path ---
const med = await createMed(uniq());
const medId = med.json.id;
const r1 = await receive(medId, { lot: 'L1', expiry: EXP_A, qty: 10, note: 'first' });
check('receive -> 201', r1.status === 201);
check('stock = 10', r1.json?.medicine?.stock === 10);
check('batch qty = 10', r1.json?.batch?.qty === 10);
let movements = await call('GET', `/api/medicines/${medId}/movements`, { token: pharmToken });
check('one movement after receive', movements.json?.items?.length === 1);
check('movement kind receive', movements.json?.items?.[0]?.kind === 'receive');
check('movement qty = 10', movements.json?.items?.[0]?.qty === 10);

// same lot+expiry merges into one batch, two movements
const r2 = await receive(medId, { lot: 'L1', expiry: EXP_A, qty: 5 });
check('merge -> 201', r2.status === 201);
check('merge stock = 15', r2.json?.medicine?.stock === 15);
const batches = await call('GET', `/api/medicines/${medId}/batches`, { token: pharmToken });
check('merge keeps one batch row', batches.json?.length === 1 && batches.json[0].qty === 15);
movements = await call('GET', `/api/medicines/${medId}/movements`, { token: pharmToken });
check('merge writes a second movement', movements.json?.items?.length === 2);

// --- validation ---
const past = await receive(medId, { lot: 'L2', expiry: '2000-01-01', qty: 1 });
check('past expiry -> 400 expired_batch', past.status === 400 && past.json?.code === 'expired_batch');
const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: process.env.CLINIC_TZ || 'Asia/Baghdad' });
const todayExpiry = await receive(medId, { lot: 'L2', expiry: todayStr, qty: 1 });
check('today expiry -> 400 expired_batch', todayExpiry.status === 400 && todayExpiry.json?.code === 'expired_batch');
const badDate = await receive(medId, { lot: 'L2', expiry: '2030-02-31', qty: 1 });
check('impossible date -> 400 expired_batch', badDate.status === 400 && badDate.json?.code === 'expired_batch');
for (const [label, qty] of [
  ['qty 0', 0],
  ['qty -1', -1],
  ['qty 1.5', 1.5],
  ['qty 1000001', 1000001],
  ['qty "abc"', 'abc'],
]) {
  const bad = await receive(medId, { lot: 'L2', expiry: EXP_A, qty });
  check(`${label} -> 400 bad_qty`, bad.status === 400 && bad.json?.code === 'bad_qty');
}
const badLot = await receive(medId, { lot: '', expiry: EXP_A, qty: 1 });
check('empty lot -> 400 bad_lot', badLot.status === 400 && badLot.json?.code === 'bad_lot');

// inactive medicine rejected
const inactive = await createMed(uniq());
await call('PATCH', `/api/medicines/${inactive.json.id}`, { token: pharmToken, body: { active: false } });
const inactiveRecv = await receive(inactive.json.id, { lot: 'L', expiry: EXP_A, qty: 1 });
check('inactive medicine -> 409 medicine_inactive', inactiveRecv.status === 409 && inactiveRecv.json?.code === 'medicine_inactive');

// --- roles (expectations from src/common/permissions.ts) ---
for (const [label, token, expected] of [
  ['reception', receptionToken, 403],
  ['doctor', doctorToken, 403],
  ['lab', labToken, 403],
  ['purchasing', purchasingToken, 403],
]) {
  const r = await receive(medId, { lot: 'R', expiry: EXP_A, qty: 1 }, token);
  check(`${label} receive -> ${expected}`, r.status === expected);
}
const anon = await receive(medId, { lot: 'R', expiry: EXP_A, qty: 1 }, null);
check('anonymous receive -> 401', anon.status === 401);
const anonRead = await call('GET', `/api/medicines/${medId}/batches`);
check('anonymous batches -> 401', anonRead.status === 401);
const adminRead = await call('GET', `/api/medicines/${medId}/batches`, { token: adminToken });
check('admin batches -> 200', adminRead.status === 200);
// NOTE: permissions.ts gives admin every permission (can() returns true), so admin
// write is allowed; the step text's "admin read-only" conflicts with PERMS.
const adminRecv = await receive(medId, { lot: 'ADM', expiry: EXP_A, qty: 1 }, adminToken);
check('admin receive -> 201 (admin has all PERMS)', adminRecv.status === 201);

// --- idempotency ---
const idemMed = await createMed(uniq());
const idemId = idemMed.json.id;
const idemKey = `key${stamp}abc`;
const payload = { lot: 'I1', expiry: EXP_A, qty: 4 };
const i1 = await receive(idemId, payload, pharmToken, idemKey);
check('idempotent first -> 201', i1.status === 201);
const i2 = await receive(idemId, payload, pharmToken, idemKey);
check('idempotent replay -> 201', i2.status === 201);
check('idempotent replay body identical', sameJson(i2.json, i1.json));
const idemMovements = await call('GET', `/api/medicines/${idemId}/movements`, { token: pharmToken });
check('idempotent replay writes no movement', idemMovements.json?.items?.length === 1);
const i3 = await receive(idemId, { ...payload, qty: 99 }, pharmToken, idemKey);
check('same key different payload -> 422', i3.status === 422 && i3.json?.code === 'idempotency_key_reuse');
const badKey = await receive(idemId, { lot: 'I2', expiry: EXP_A, qty: 1 }, pharmToken, 'short');
check('bad key -> 400 bad_idempotency_key', badKey.status === 400 && badKey.json?.code === 'bad_idempotency_key');

// --- concurrency: 10 parallel receives, same medicine + lot ---
const c1 = await createMed(uniq());
const c1Id = c1.json.id;
const c1Results = await Promise.all(
  Array.from({ length: 10 }, () => receive(c1Id, { lot: 'SAME', expiry: EXP_A, qty: 1 })),
);
check('concurrent same-lot: all 201', c1Results.every((r) => r.status === 201));
const c1Batches = await call('GET', `/api/medicines/${c1Id}/batches`, { token: pharmToken });
check('concurrent same-lot: one batch qty 10', c1Batches.json?.length === 1 && c1Batches.json[0].qty === 10);
const c1Med = await call('GET', `/api/medicines?q=${encodeURIComponent(c1.json.name)}`, { token: pharmToken });
check('concurrent same-lot: stock 10', c1Med.json?.items?.[0]?.stock === 10);
const c1Mov = await call('GET', `/api/medicines/${c1Id}/movements`, { token: pharmToken });
check('concurrent same-lot: 10 movements', c1Mov.json?.items?.length === 10);

// --- concurrency: 10 parallel receives, different lots ---
const c2 = await createMed(uniq());
const c2Id = c2.json.id;
const c2Results = await Promise.all(
  Array.from({ length: 10 }, (_, i) => receive(c2Id, { lot: `LOT-${i}`, expiry: EXP_B, qty: 2 })),
);
check('concurrent different-lots: all 201', c2Results.every((r) => r.status === 201));
const c2Batches = await call('GET', `/api/medicines/${c2Id}/batches`, { token: pharmToken });
check('concurrent different-lots: 10 batches', c2Batches.json?.length === 10);
const c2Med = await call('GET', `/api/medicines?q=${encodeURIComponent(c2.json.name)}`, { token: pharmToken });
check('concurrent different-lots: stock 20', c2Med.json?.items?.[0]?.stock === 20);
const c2Mov = await call('GET', `/api/medicines/${c2Id}/movements`, { token: pharmToken });
check('concurrent different-lots: 10 movements', c2Mov.json?.items?.length === 10);

// --- concurrency: 5 parallel identical requests with one Idempotency-Key ---
const c3 = await createMed(uniq());
const c3Id = c3.json.id;
const sharedKey = `shared${stamp}xyz`;
const sharedPayload = { lot: 'SHARED', expiry: EXP_B, qty: 3 };
const c3Results = await Promise.all(
  Array.from({ length: 5 }, () => receive(c3Id, sharedPayload, pharmToken, sharedKey)),
);
check('same-key parallel: all 201', c3Results.every((r) => r.status === 201));
check(
  'same-key parallel: identical bodies',
  c3Results.every((r) => sameJson(r.json, c3Results[0].json)),
);
const c3Mov = await call('GET', `/api/medicines/${c3Id}/movements`, { token: pharmToken });
check('same-key parallel: exactly one movement', c3Mov.json?.items?.length === 1);
const c3Batches = await call('GET', `/api/medicines/${c3Id}/batches`, { token: pharmToken });
check('same-key parallel: batch qty 3', c3Batches.json?.length === 1 && c3Batches.json[0].qty === 3);

// --- stock invariant script ---
const invariant = spawnSync(process.execPath, ['scripts/check-stock-invariant.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env },
  encoding: 'utf8',
});
console.log('  INVARIANT:', (invariant.stdout || '').trim(), (invariant.stderr || '').trim());
check('check-stock-invariant.mjs exit 0', invariant.status === 0);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
