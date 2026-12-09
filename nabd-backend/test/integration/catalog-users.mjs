// POST /api/catalog/users: valid users.html payload -> 201, duplicate username -> 409,
// missing permission -> 403, concurrent duplicates -> exactly one 201.
import { call, login } from '../helpers.mjs';

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');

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

const stamp = Date.now().toString().slice(-6);

// Pick a doctor that has no user account yet (same rule the users.html form enforces).
const doctorsRes = await call('GET', '/api/catalog/doctors', { token: adminToken });
const usersRes = await call('GET', '/api/catalog/users', { token: adminToken });
check('doctors list -> 200', doctorsRes.status === 200);
check('users list -> 200', usersRes.status === 200);
const linked = new Set(
  (Array.isArray(usersRes.json) ? usersRes.json : []).map((u) => String(u.doctorId)),
);
const doctor = (Array.isArray(doctorsRes.json) ? doctorsRes.json : []).find(
  (d) => !linked.has(String(d.id)),
);

const username = `it_doc_${stamp}`;
const body = {
  username,
  password: 'Test#12345',
  role: 'doctor',
  isActive: true,
  doctorId: doctor ? String(doctor.id) : '',
};
const created = [];

// happy path: exactly the payload api.js sends from users.html
const r1 = await call('POST', '/api/catalog/users', { token: adminToken, body });
check('new doctor user -> 201', r1.status === 201);
check('role persisted', r1.json && r1.json.role === 'doctor');
check('isActive persisted', r1.json && r1.json.isActive === true);
if (doctor) check('doctorId persisted', String(r1.json?.doctorId) === String(doctor.id));
if (r1.json && r1.json.id != null) created.push(r1.json.id);

// the created user can log in
const loginRes = await call('POST', '/api/auth/login', {
  body: { username, password: body.password },
});
check('new user login -> 200', loginRes.status === 200);
check('login returns token', !!(loginRes.json && loginRes.json.token));

// duplicate username -> 409 (never 400/500)
const r2 = await call('POST', '/api/catalog/users', { token: adminToken, body });
check('duplicate username -> 409', r2.status === 409);
check('duplicate code', r2.json && r2.json.code === 'duplicate_username');

// permission: reception has no `manage`
const r3 = await call('POST', '/api/catalog/users', {
  token: receptionToken,
  body: { username: `it_noperm_${stamp}`, password: 'Test#12345', role: 'reception' },
});
check('reception create -> 403', r3.status === 403);

// concurrency: 4 identical creates -> one 201, three 409 (unique index, no pre-check)
const raceBody = {
  username: `it_race_${stamp}`,
  password: 'Test#12345',
  role: 'reception',
  isActive: true,
};
const results = await Promise.all(
  Array.from({ length: 4 }, () =>
    call('POST', '/api/catalog/users', { token: adminToken, body: raceBody }),
  ),
);
check('concurrent: one 201', results.filter((r) => r.status === 201).length === 1);
check('concurrent: three 409', results.filter((r) => r.status === 409).length === 3);
for (const r of results) {
  if (r.status === 201 && r.json && r.json.id != null) created.push(r.json.id);
}

// leave the (throwaway) test database without the probe users
for (const id of created) {
  const del = await call('DELETE', `/api/catalog/users/${id}`, { token: adminToken });
  check(`cleanup delete ${id}`, del.status === 200);
}

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
