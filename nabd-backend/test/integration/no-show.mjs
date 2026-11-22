import { call, login, dbQuery } from '../helpers.mjs';

const adminToken = await login('admin', 'ChangeMe!123');

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label); failed += 1; }
}

const doctorId = 1;
const pastDate = '2020-01-01';
const futureDate = '2030-01-01';

// past محجوز without visit
const r1 = await dbQuery(
  `INSERT INTO appointments (doctor_id, date, time, active, status, version) VALUES ($1,$2,$3,true,'محجوز',1) RETURNING id`,
  [doctorId, pastDate, '09:00'],
);
const pastNoVisitId = r1.rows[0].id;

// past محجوز with visit
const r2 = await dbQuery(
  `INSERT INTO appointments (doctor_id, date, time, active, status, version) VALUES ($1,$2,$3,true,'محجوز',1) RETURNING id`,
  [doctorId, pastDate, '09:30'],
);
const pastWithVisitId = r2.rows[0].id;
await dbQuery(`INSERT INTO visits (appt_id, patient_id, doctor_id, version) VALUES ($1,NULL,$2,1)`, [pastWithVisitId, doctorId]);

// past حضر without visit
const r3 = await dbQuery(
  `INSERT INTO appointments (doctor_id, date, time, active, status, version) VALUES ($1,$2,$3,true,'حضر',1) RETURNING id`,
  [doctorId, pastDate, '10:00'],
);
const pastArrivedId = r3.rows[0].id;

// today
const today = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.CLINIC_TZ || 'Asia/Baghdad' }).format(new Date());
const r4 = await dbQuery(
  `INSERT INTO appointments (doctor_id, date, time, active, status, version) VALUES ($1,$2,$3,true,'محجوز',1) RETURNING id`,
  [doctorId, today, '11:00'],
);
const todayId = r4.rows[0].id;

// future
const r5 = await dbQuery(
  `INSERT INTO appointments (doctor_id, date, time, active, status, version) VALUES ($1,$2,$3,true,'محجوز',1) RETURNING id`,
  [doctorId, futureDate, '11:30'],
);
const futureId = r5.rows[0].id;

// trigger
const trig = await call('POST', '/api/admin/jobs/no-show', { token: adminToken });
check('trigger -> 200', trig.status === 200);
check('changed includes past no-visit', (trig.json?.ids || []).includes(pastNoVisitId));

// verify statuses
const q = await dbQuery(`SELECT id, status, active FROM appointments WHERE id = ANY($1)`, [[pastNoVisitId, pastWithVisitId, pastArrivedId, todayId, futureId]]);
const byId = Object.fromEntries(q.rows.map((r) => [r.id, r]));
check('past no-visit -> لم يحضر', byId[pastNoVisitId].status === 'لم يحضر');
check('past no-visit active false', byId[pastNoVisitId].active === false);
check('past with visit untouched', byId[pastWithVisitId].status === 'محجوز');
check('past arrived untouched', byId[pastArrivedId].status === 'حضر');
check('today untouched', byId[todayId].status === 'محجوز');
check('future untouched', byId[futureId].status === 'محجوز');

// second trigger -> 0
const trig2 = await call('POST', '/api/admin/jobs/no-show', { token: adminToken });
check('second trigger changed 0', trig2.json?.changed === 0);

// non-admin 403
const receptionToken = await login('reception', 'Reception#123');
const r403 = await call('POST', '/api/admin/jobs/no-show', { token: receptionToken });
check('reception -> 403', r403.status === 403);

// concurrency: 5 triggers on fresh rows? Use one new row
const r6 = await dbQuery(
  `INSERT INTO appointments (doctor_id, date, time, active, status, version) VALUES ($1,$2,$3,true,'محجوز',1) RETURNING id`,
  [doctorId, '2020-02-02', '12:00'],
);
const concId = r6.rows[0].id;
const tasks = Array.from({ length: 5 }, () => call('POST', '/api/admin/jobs/no-show', { token: adminToken }));
const results = await Promise.all(tasks);
const totalChanged = results.reduce((s, r) => s + (r.json?.changed || 0), 0);
check('concurrency total changed = 1', totalChanged === 1);

// slot reuse: book same slot via public? skip; assert status changed enough
console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
