// User account lifecycle: create / list / update / delete + login via the API.
// Mirrors what ClinicWeb users.html sends (string doctorId, optional blank password).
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
const noHash = (u) => !!u && !('passwordHash' in u) && !('password_hash' in u) && !('tokenVersion' in u);
const loginStatus = async (username, password) =>
  (await call('POST', '/api/auth/login', { body: { username, password } })).status;

const stamp = Date.now().toString().slice(-6);
const created = [];

// Pick a doctor with no account yet (users.html enforces one account per doctor).
const doctorsRes = await call('GET', '/api/catalog/doctors', { token: adminToken });
const usersRes = await call('GET', '/api/catalog/users', { token: adminToken });
check('doctors list -> 200', doctorsRes.status === 200);
check('users list -> 200', usersRes.status === 200);
check('list never leaks passwordHash', Array.isArray(usersRes.json) && usersRes.json.every(noHash));
const linked = new Set((usersRes.json || []).map((u) => String(u.doctorId)));
const doctor = (doctorsRes.json || []).find((d) => !linked.has(String(d.id)));

const username = `it_doc_${stamp}`;
const password = 'Test#12345';
const createBody = {
  username,
  password,
  role: 'doctor',
  isActive: true,
  doctorId: doctor ? String(doctor.id) : '',
};

// --- create
const r1 = await call('POST', '/api/catalog/users', { token: adminToken, body: createBody });
check('new doctor user -> 201', r1.status === 201);
check('create never leaks passwordHash', noHash(r1.json));
check('role persisted', r1.json && r1.json.role === 'doctor');
check('isActive persisted', r1.json && r1.json.isActive === true);
if (doctor) check('doctorId persisted', String(r1.json?.doctorId) === String(doctor.id));
const uid = r1.json && r1.json.id;
if (uid != null) created.push(uid);

const listAfterCreate = await call('GET', '/api/catalog/users', { token: adminToken });
check(
  'created user appears in list',
  Array.isArray(listAfterCreate.json) && listAfterCreate.json.some((u) => u.id === uid && noHash(u)),
);
check('new user login -> 200', (await loginStatus(username, password)) === 200);

// --- update without a password change
const renamed = `${username}_r`;
const r2 = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { username: renamed, role: 'doctor', isActive: true, doctorId: String(doctor?.id ?? '') },
});
check('update (no password) -> 200', r2.status === 200);
check('update never leaks passwordHash', noHash(r2.json));
check('username updated', r2.json && r2.json.username === renamed);
check('login with unchanged password (new username) -> 200', (await loginStatus(renamed, password)) === 200);
check('old username rejected -> 401', (await loginStatus(username, password)) === 401);

// --- blank password on edit keeps the current one
const r3 = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { username: renamed, password: '   ', role: 'doctor' },
});
check('blank password update -> 200', r3.status === 200);
check('blank password did not change it -> 200', (await loginStatus(renamed, password)) === 200);

// --- change password
const password2 = 'Test#67890';
const r4 = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { password: password2 },
});
check('password change -> 200', r4.status === 200);
check('old password rejected -> 401', (await loginStatus(renamed, password)) === 401);
check('new password login -> 200', (await loginStatus(renamed, password2)) === 200);

// --- toggling isActive
const r5 = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { isActive: false },
});
check('deactivate -> 200', r5.status === 200 && r5.json && r5.json.isActive === false);
check('inactive user cannot log in -> 401', (await loginStatus(renamed, password2)) === 401);
const r6 = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { isActive: true },
});
check('reactivate -> 200', r6.status === 200 && r6.json && r6.json.isActive === true);
check('reactivated user logs in -> 200', (await loginStatus(renamed, password2)) === 200);

// --- role / doctorId changes
const r7 = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { role: 'reception' },
});
check('role change -> 200', r7.status === 200 && r7.json && r7.json.role === 'reception');
check('role change clears doctorId', r7.json && r7.json.doctorId === null);
const r8 = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { role: 'doctor', doctorId: String(doctor?.id ?? '') },
});
check('role back to doctor -> 200', r8.status === 200 && r8.json && r8.json.role === 'doctor');
if (doctor) check('doctorId set again', String(r8.json?.doctorId) === String(doctor.id));

// --- invalid doctor reference
const badCreate = await call('POST', '/api/catalog/users', {
  token: adminToken,
  body: { username: `it_bad_${stamp}`, password, role: 'doctor', doctorId: '999999' },
});
check('invalid doctor on create -> 400', badCreate.status === 400);
check('invalid_doctor_ref code', badCreate.json && badCreate.json.code === 'invalid_doctor_ref');
const badUpdate = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { doctorId: '999999' },
});
check('invalid doctor on update -> 400', badUpdate.status === 400);

// --- duplicate username on create and on update
const dupCreate = await call('POST', '/api/catalog/users', {
  token: adminToken,
  body: { username: 'admin', password, role: 'reception' },
});
check('duplicate create -> 409', dupCreate.status === 409);
check('duplicate_username code', dupCreate.json && dupCreate.json.code === 'duplicate_username');
const dupUpdate = await call('PUT', `/api/catalog/users/${uid}`, {
  token: adminToken,
  body: { username: 'admin' },
});
check('duplicate update -> 409', dupUpdate.status === 409);

// --- missing records
const missing = await call('PUT', '/api/catalog/users/999999', {
  token: adminToken,
  body: { isActive: true },
});
check('update missing -> 404', missing.status === 404 && missing.json.code === 'user_not_found');
const missingDelete = await call('DELETE', '/api/catalog/users/999999', { token: adminToken });
check('delete missing -> 404', missingDelete.status === 404);

// --- permission (manage is admin-only for every user operation)
const permBody = { username: `it_perm_${stamp}`, password, role: 'reception' };
check('reception GET users -> 403', (await call('GET', '/api/catalog/users', { token: receptionToken })).status === 403);
check(
  'reception POST users -> 403',
  (await call('POST', '/api/catalog/users', { token: receptionToken, body: permBody })).status === 403,
);
check(
  'reception PUT users -> 403',
  (await call('PUT', `/api/catalog/users/${uid}`, { token: receptionToken, body: { isActive: true } })).status === 403,
);
check(
  'reception DELETE users -> 403',
  (await call('DELETE', `/api/catalog/users/${uid}`, { token: receptionToken })).status === 403,
);

// --- every role accepted (users.html role select values)
for (const role of ['admin', 'reception', 'pharmacist', 'lab', 'purchasing']) {
  const roleUser = `it_${role}_${stamp}`;
  const res = await call('POST', '/api/catalog/users', {
    token: adminToken,
    body: { username: roleUser, password, role, isActive: true },
  });
  check(`create role ${role} -> 201`, res.status === 201 && res.json && res.json.role === role);
  if (res.json && res.json.id != null) created.push(res.json.id);
}

// --- delete
const del = await call('DELETE', `/api/catalog/users/${uid}`, { token: adminToken });
check('delete -> 200', del.status === 200);
check('delete body', del.json && del.json.deleted === true && del.json.id === uid);
const listAfterDelete = await call('GET', '/api/catalog/users', { token: adminToken });
check(
  'deleted user gone from list',
  Array.isArray(listAfterDelete.json) && !listAfterDelete.json.some((u) => u.id === uid),
);
check('deleted user cannot log in -> 401', (await loginStatus(renamed, password2)) === 401);

// --- cleanup: the test database must not keep any probe accounts
for (const id of created) {
  const res = await call('DELETE', `/api/catalog/users/${id}`, { token: adminToken });
  check(`cleanup delete ${id}`, res.status === 200 || res.status === 404);
}
const finalList = await call('GET', '/api/catalog/users', { token: adminToken });
check(
  'no probe users left',
  Array.isArray(finalList.json) && !finalList.json.some((u) => String(u.username).startsWith('it_')),
);

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
