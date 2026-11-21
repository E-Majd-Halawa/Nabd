import assert from 'node:assert/strict';
import { call, login, nextWorkday } from '../helpers.mjs';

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

const adminToken = await login('admin', 'ChangeMe!123');
const doctorToken = await login('doctor', 'Demo#12345');

// Create >= 25 appointments over several days for two doctors (doctorId 1 and 2).
// Ensure doctor 2 exists.
await call('POST', '/api/catalog/doctors', { token: adminToken, body: { name: 'Dr. Two', clinicId: null, specialtyId: null } }).catch(() => {});

const dates = [];
for (let i = 1; i <= 5; i += 1) dates.push(nextWorkday(i));
const times = ['08:00', '08:30', '09:00', '09:30', '10:00'];

// create a patient for appointments
const pat = await call('POST', '/api/patients', { token: adminToken, body: { name: 'Paging Patient', phone: '0509998888' } });
const patientId = pat.json?.id;

let created = 0;
const createdPairs = [];
const createdIds = [];
for (const d of dates) {
  for (const t of times) {
    for (const docId of [1, 2]) {
      const r = await call('POST', '/api/appointments', {
        token: adminToken,
        body: { doctorId: docId, patientId, date: d, time: t },
      });
      if (r.status === 201 || r.status === 200) {
        created += 1;
        createdPairs.push({ doctorId: docId, date: d, time: t });
        if (r.json?.id) createdIds.push(r.json.id);
      }
    }
  }
}
ok(created >= 25, `created >= 25 appointments (got ${created})`);

// Paging: visit every row exactly once in correct order.
const sorted = [...createdPairs].sort((a, b) => {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.time !== b.time) return a.time < b.time ? -1 : 1;
  return a.doctorId - b.doctorId;
});

// We page over ALL appointments (no doctor filter) with limit 10.
let cursor = null;
const visited = [];
let pages = 0;
while (true) {
  const url = cursor
    ? `/api/appointments?limit=10&cursor=${encodeURIComponent(cursor)}`
    : '/api/appointments?limit=10';
  const r = await call('GET', url, { token: adminToken });
  ok(r.status === 200, `page ${pages + 1} -> 200 (got ${r.status})`);
  ok(r.json && Array.isArray(r.json.items), `page ${pages + 1} has items array`);
  const items = r.json.items || [];
  for (const it of items) visited.push({ doctorId: it.doctorId, date: it.date, time: it.time, id: it.id });
  pages += 1;
  if (r.json.nextCursor === null) break;
  cursor = r.json.nextCursor;
  if (pages > 100) break;
}
ok(pages >= 3, `multiple pages (got ${pages})`);

// verify order and no duplicates by id
const ids = visited.map((v) => v.id);
ok(new Set(ids).size === ids.length, 'no duplicate ids across pages');
// every created appointment appears exactly once
const visitedIdSet = new Set(ids);
ok(createdIds.every((id) => visitedIdSet.has(id)), 'all created appointments are visited');
ok(createdIds.length === createdIds.filter((id) => ids.filter((x) => x === id).length === 1).length, 'created appointments appear exactly once');
// verify sorted order
let inOrder = true;
for (let i = 1; i < visited.length; i++) {
  const a = visited[i - 1];
  const b = visited[i];
  if (a.date > b.date) inOrder = false;
  else if (a.date === b.date && a.time > b.time) inOrder = false;
  else if (a.date === b.date && a.time === b.time && a.id > b.id) inOrder = false;
}
ok(inOrder, 'visited in stable order');
ok(visited.length >= created, `visited at least all created (got ${visited.length} vs ${created})`);

// last page nextCursor null already checked by loop exit

// bad cursor -> 400
const bad = await call('GET', '/api/appointments?limit=10&cursor=!!!notbase64!!!', { token: adminToken });
ok(bad.status === 400, `bad cursor -> 400 (got ${bad.status})`);
ok(bad.json?.code === 'bad_cursor', `code bad_cursor (got ${bad.json?.code})`);

// tampered cursor (valid base64 but bad shape) -> 400
const tampered = Buffer.from(JSON.stringify({ d: 123, t: '08:00', i: 'x' })).toString('base64url');
const tamperedRes = await call('GET', `/api/appointments?limit=10&cursor=${tampered}`, { token: adminToken });
ok(tamperedRes.status === 400, `tampered cursor -> 400 (got ${tamperedRes.status})`);

// bad status -> 400
const badStatus = await call('GET', '/api/appointments?limit=10&status=invalid', { token: adminToken });
ok(badStatus.status === 400, `bad status -> 400 (got ${badStatus.status})`);
ok(badStatus.json?.code === 'bad_status', `code bad_status (got ${badStatus.json?.code})`);

// status filter works
const statusFiltered = await call('GET', '/api/appointments?limit=50&status=محجوز', { token: adminToken });
ok(statusFiltered.status === 200, 'status filter -> 200');
if (Array.isArray(statusFiltered.json?.items)) {
  ok(statusFiltered.json.items.every((a) => a.status === 'محجوز'), 'status filter returns only محجوز rows');
}

// patientId filter works
const patientFiltered = await call('GET', `/api/appointments?limit=50&patientId=${patientId}`, { token: adminToken });
ok(patientFiltered.status === 200, 'patientId filter -> 200');
ok(Array.isArray(patientFiltered.json?.items), 'patientId filter returns items array');
ok((patientFiltered.json?.items || []).every((a) => a.patientId === patientId), 'patientId filter correct');

// doctor scoping: doctor role only sees own rows even passing doctorId=2
const docPage = await call('GET', '/api/appointments?limit=50&doctorId=2', { token: doctorToken });
ok(docPage.status === 200, 'doctor paging -> 200');
ok(Array.isArray(docPage.json?.items), 'doctor paging returns items array');
const docItems = docPage.json.items || [];
ok(docItems.every((a) => a.doctorId === 1), 'doctor only sees own rows (doctorId=1)');

// legacy no-param returns array + Deprecation header
const legacy = await call('GET', '/api/appointments', { token: adminToken });
ok(Array.isArray(legacy.json), 'legacy returns array');
ok(legacy.headers.get('deprecation') === 'true', 'legacy has Deprecation: true header');

// limit clamp: >500 clamped (no error)
const big = await call('GET', '/api/appointments?limit=1000', { token: adminToken });
ok(big.status === 200, 'limit=1000 -> 200 (clamped)');
if (Array.isArray(big.json?.items)) ok(big.json.items.length <= 500, 'limit=1000 clamped to <=500 rows');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
