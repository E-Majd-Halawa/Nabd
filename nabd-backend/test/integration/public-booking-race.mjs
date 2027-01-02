import { call, login, nextWorkday, uniquePerson } from '../helpers.mjs';

let passed = 0;
let failed = 0;
function ok(cond, msg) {
  if (cond) {
    passed += 1;
    console.log('  PASS:', msg);
  } else {
    failed += 1;
    console.log('  FAIL:', msg);
  }
}

const adminToken = await login();
const date = nextWorkday(6);
const doctorId = 1;
const times = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];
const people = times.map(() => uniquePerson());

// 8 concurrent bookings: distinct people, same doctor/date, distinct times.
const results = await Promise.all(
  times.map((time, i) =>
    call('POST', '/api/public/book', {
      body: { name: people[i].name, phone: people[i].phone, doctorId, date, time, consent: true },
    }),
  ),
);

const created = results
  .map((res, i) => ({ res, time: times[i] }))
  .filter(({ res }) => res.status === 201);

console.log(`  INFO: 201 count = ${created.length}/8 (date=${date})`);
ok(created.length >= 5, `at least 5 of 8 concurrent bookings returned 201 (got ${created.length})`);

for (const { res, time } of created) {
  ok(res.json?.ok === true, `booking ${time} returned ok:true`);
  ok(res.json?.date === date, `booking ${time} returned date ${date}`);
  ok(res.json?.time === time, `booking ${time} returned its own time`);
}

const pairs = created.map(({ res }) => `${res.json.date}|${res.json.time}`);
ok(new Set(pairs).size === pairs.length, 'returned date+time pairs are unique');

// Verify uniqueness in the database through an authenticated admin listing.
const list = await call('GET', '/api/appointments', { token: adminToken });
ok(list.status === 200, `GET /api/appointments -> 200 (got ${list.status})`);
const rows = Array.isArray(list.json) ? list.json : [];
const dbRows = rows.filter(
  (a) => Number(a.doctorId) === doctorId && a.date === date && times.includes(a.time),
);
ok(dbRows.length === created.length, `DB has exactly ${created.length} created rows (got ${dbRows.length})`);

for (const { res, time } of created) {
  const matches = dbRows.filter((a) => a.time === time);
  ok(matches.length === 1, `DB has exactly one row for ${time} (got ${matches.length})`);
}

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
