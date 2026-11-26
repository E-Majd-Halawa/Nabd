import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';

const BASE = process.env.BASE || 'http://localhost:3000';

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label); failed += 1; }
}

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

// Create pharmacist/lab/purchasing users for role-denial checks.
for (const [uname, role] of [['pharmacist_daily', 'pharmacist'], ['lab_daily', 'lab'], ['purchasing_daily', 'purchasing']]) {
  const h = bcrypt.hashSync('Role#1234', 10);
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active)
     VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [uname, h, role],
  );
}
const pharmacistToken = await login('pharmacist_daily', 'Role#1234');
const labToken = await login('lab_daily', 'Role#1234');
const purchasingToken = await login('purchasing_daily', 'Role#1234');

const day = nextWorkday(22);
const nextDay = nextWorkday(23);

// create a patient + appointment + visit on `day` for doctor 1
const p = await call('POST', '/api/patients', { token: receptionToken, body: { name: 'Daily Patient', phone: '0507776661' } });
const appt = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId: 1, patientId: p.json.id, date: day, time: '10:00' } });
check('appt created', appt.status === 201);

// Insert visit + invoice directly on the test day for visits/billing aggregation.
const visitDayUtc = `${day}T07:00:00.000Z`;
const vr = await dbQuery(
  `INSERT INTO visits (appt_id, patient_id, doctor_id, status, started_at, created_at, updated_at)
   VALUES ($1, $2, 1, 'مكتمل', $3::timestamptz, $3::timestamptz, $3::timestamptz) RETURNING id`,
  [appt.json.id, p.json.id, visitDayUtc],
);
const visitId = vr.rows[0].id;
await dbQuery(
  `INSERT INTO invoices (visit_id, total, version, created_at, updated_at)
   VALUES ($1, 50.00, 1, $2::timestamptz, $2::timestamptz)`,
  [visitId, visitDayUtc],
);
// null-doctor invoice bucket
await dbQuery(
  `INSERT INTO invoices (visit_id, total, version, created_at, updated_at)
   VALUES (NULL, 25.00, 1, $1::timestamptz, $1::timestamptz)`,
  [visitDayUtc],
);

// Insert payments with controlled timestamps: 23:30 clinic (same day) and 00:30 next day
const lateNightUtc = `${day}T20:30:00.000Z`;   // 23:30 Baghdad
const nextEarlyUtc = `${day}T21:30:00.000Z`;   // 00:30 next day Baghdad
await dbQuery(`INSERT INTO payments (amount, method, created_at) VALUES (10.00, 'نقد', $1::timestamptz)`, [lateNightUtc]);
await dbQuery(`INSERT INTO payments (amount, method, created_at) VALUES (5.00, 'بطاقة', $1::timestamptz)`, [nextEarlyUtc]);
await dbQuery(`INSERT INTO refunds (amount, created_at) VALUES (2.00, $1::timestamptz)`, [lateNightUtc]);
await dbQuery(`INSERT INTO expenses (amount, created_at) VALUES (1.00, $1::timestamptz)`, [lateNightUtc]);

// collected on `day` should be 10.00 (23:30), not 5.00 (next day)
const r = await call('GET', `/api/reports/daily?date=${day}`, { token: adminToken });
check('admin daily -> 200', r.status === 200);
check('date matches', r.json?.date === day);
check('appointments.total >= 1', (r.json?.appointments?.total || 0) >= 1);
check('visits.started >= 1', (r.json?.visits?.started || 0) >= 1);
check('billing.invoices >= 1', (r.json?.billing?.invoices || 0) >= 1);
check('billing.billed >= 50', (r.json?.billing?.billed || 0) >= 50);
check('collected = 10.00 (timezone)', r.json?.billing?.collected === 10);
check('refunded = 2.00', r.json?.billing?.refunded === 2);
check('expenses = 1.00', r.json?.billing?.expenses === 1);
check('netCash = 7.00', r.json?.billing?.netCash === 7);
check('payments byMethod نقد = 10', r.json?.payments?.byMethod?.['نقد'] === 10);
check('byDoctor sums appointments', (r.json?.byDoctor || []).reduce((s, d) => s + d.appointments, 0) === (r.json?.appointments?.total || 0));
check('byDoctor sums completed', (r.json?.byDoctor || []).reduce((s, d) => s + d.completed, 0) === (r.json?.visits?.completed || 0));
check('byDoctor sums billed', Math.round((r.json?.byDoctor || []).reduce((s, d) => s + d.billed, 0) * 100) / 100 === (r.json?.billing?.billed || 0));

// empty/future day -> zeros with all status keys
const future = nextWorkday(27);
const empty = await call('GET', `/api/reports/daily?date=${future}`, { token: receptionToken });
check('empty day -> 200', empty.status === 200);
check('empty appointments.total = 0', empty.json?.appointments?.total === 0);
const expectedStatuses = ['محجوز', 'تم الحضور', 'ملغي', 'لم يحضر'];
check('empty byStatus exact keys', JSON.stringify(Object.keys(empty.json?.appointments?.byStatus || {}).sort()) === JSON.stringify(expectedStatuses.slice().sort()));
check('empty billing.collected = 0', empty.json?.billing?.collected === 0);

// default date (no param) -> 200
const def = await call('GET', '/api/reports/daily', { token: receptionToken });
check('default date -> 200', def.status === 200);

// invalid date -> 400
const bad = await call('GET', '/api/reports/daily?date=not-a-date', { token: adminToken });
check('invalid date -> 400', bad.status === 400);
const bad2 = await call('GET', '/api/reports/daily?date=2026-13-40', { token: adminToken });
check('invalid date value -> 400', bad2.status === 400);

// role denials
const doc = await call('GET', `/api/reports/daily?date=${day}`, { token: doctorToken });
check('doctor -> 403', doc.status === 403);
const ph = await call('GET', `/api/reports/daily?date=${day}`, { token: pharmacistToken });
check('pharmacist -> 403', ph.status === 403);
const lb = await call('GET', `/api/reports/daily?date=${day}`, { token: labToken });
check('lab -> 403', lb.status === 403);
const pu = await call('GET', `/api/reports/daily?date=${day}`, { token: purchasingToken });
check('purchasing -> 403', pu.status === 403);
const anon = await call('GET', `/api/reports/daily?date=${day}`);
check('anonymous -> 401', anon.status === 401);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
