import { call, login, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';
import { spawnSync } from 'node:child_process';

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
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'pharmacist', 0, true) ON CONFLICT (username) DO NOTHING`, ['e_pharm', hash]);
const pharmToken = await login('e_pharm', 'Role#1234');

// medicine with an expired batch (inserted directly) + a valid batch
const med = await call('POST', '/api/medicines', { token: pharmToken, body: { name: `ExpMed-${stamp}`, strength: '500mg', form: 'tablet', price: 1.0, minStock: 0 } });
if (med.status !== 201) throw new Error(`med: ${JSON.stringify(med.json)}`);
const medId = med.json.id;

// expired batch (qty 7) inserted directly (API rejects past expiry)
await dbQuery(`INSERT INTO med_batches (medicine_id, lot, expiry, qty, note) VALUES ($1, $2, $3, 7, NULL)`, [medId, `OLD-${stamp}`, '2020-01-01']);
// valid batch (qty 5)
await call('POST', `/api/medicines/${medId}/batches`, { token: pharmToken, body: { lot: `NEW-${stamp}`, expiry: '2030-01-01', qty: 5 } });
// set stock to 12 (7 expired + 5 valid)
await dbQuery(`UPDATE medicines SET stock = 12 WHERE id = $1`, [medId]);

// ---------------------------------------------------------------- first run expires the batch
const beforeMovs = await dbQuery(`SELECT count(*)::int AS n FROM stock_movements WHERE medicine_id = $1 AND kind = 'expire'`, [medId]);
const run1 = await call('POST', '/api/admin/jobs/expiry', { token: adminToken });
check('expiry run1 -> 200', run1.status === 200);
check('expired count = 1', run1.json?.expired === 1);
const batchAfter = await dbQuery(`SELECT qty FROM med_batches WHERE medicine_id = $1 AND expiry = '2020-01-01'`, [medId]);
check('expired batch zeroed', batchAfter.rows[0]?.qty === 0);
const stockAfter = await dbQuery(`SELECT stock FROM medicines WHERE id = $1`, [medId]);
check('stock recomputed = 5', Number(stockAfter.rows[0].stock) === 5);
const movsAfter = await dbQuery(`SELECT count(*)::int AS n FROM stock_movements WHERE medicine_id = $1 AND kind = 'expire'`, [medId]);
check('one expire movement written', movsAfter.rows[0].n === beforeMovs.rows[0].n + 1);
const mov = await dbQuery(`SELECT kind, qty FROM stock_movements WHERE medicine_id = $1 AND kind = 'expire' ORDER BY id DESC LIMIT 1`, [medId]);
check('expire movement qty = 7', mov.rows[0]?.qty === 7);

// ---------------------------------------------------------------- second run no-op
const run2 = await call('POST', '/api/admin/jobs/expiry', { token: adminToken });
check('expiry run2 -> 200', run2.status === 200);
check('second run expired = 0', run2.json?.expired === 0);
const movsAfter2 = await dbQuery(`SELECT count(*)::int AS n FROM stock_movements WHERE medicine_id = $1 AND kind = 'expire'`, [medId]);
check('no new expire movement on second run', movsAfter2.rows[0].n === movsAfter.rows[0].n);

// ---------------------------------------------------------------- non-expired batch untouched
const validBatch = await dbQuery(`SELECT qty FROM med_batches WHERE medicine_id = $1 AND expiry = '2030-01-01'`, [medId]);
check('valid batch untouched (qty 5)', validBatch.rows[0]?.qty === 5);

// ---------------------------------------------------------------- warning dedup
// Create a medicine with a batch expiring within warnDays (default 90)
const med2 = await call('POST', '/api/medicines', { token: pharmToken, body: { name: `WarnMed-${stamp}`, strength: '500mg', form: 'tablet', price: 1.0, minStock: 0 } });
const med2Id = med2.json.id;
const soonExpiry = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
await call('POST', `/api/medicines/${med2Id}/batches`, { token: pharmToken, body: { lot: `SOON-${stamp}`, expiry: soonExpiry, qty: 3 } });

const warnRun1 = await call('POST', '/api/admin/jobs/expiry', { token: adminToken });
check('warn run1 -> 200', warnRun1.status === 200);
const warnCount1 = await dbQuery(`SELECT count(*)::int AS n FROM notifications WHERE type = 'expiry_warning'`);
check('at least one warning created', warnCount1.rows[0].n >= 1);

const warnRun2 = await call('POST', '/api/admin/jobs/expiry', { token: adminToken });
check('warn run2 -> 200', warnRun2.status === 200);
const warnCount2 = await dbQuery(`SELECT count(*)::int AS n FROM notifications WHERE type = 'expiry_warning'`);
check('warning deduped (no new on second run)', warnCount2.rows[0].n === warnCount1.rows[0].n);

// ---------------------------------------------------------------- role negatives
const anon = await call('POST', '/api/admin/jobs/expiry');
check('anonymous -> 401', anon.status === 401);
for (const [label, token] of [['reception', receptionToken], ['doctor', doctorToken], ['pharmacist', pharmToken]]) {
  const r = await call('POST', '/api/admin/jobs/expiry', { token });
  check(`${label} -> 403`, r.status === 403);
}

// ---------------------------------------------------------------- concurrency: 5 parallel triggers
const concResults = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/api/admin/jobs/expiry', { token: adminToken })));
check('concurrency: all 200', concResults.every((r) => r.status === 200));

// ---------------------------------------------------------------- invariant
const invariant = spawnSync(process.execPath, ['scripts/check-stock-invariant.mjs'], { cwd: process.cwd(), env: { ...process.env }, encoding: 'utf8' });
console.log('  INVARIANT:', (invariant.stdout || '').trim(), (invariant.stderr || '').trim());
check('check-stock-invariant.mjs exit 0', invariant.status === 0);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
