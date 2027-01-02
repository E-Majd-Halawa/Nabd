// Permission matrix harness (step 21).
// Every route that exists today is listed once with the permission it requires. For each row
// and each role the harness asserts the authorization outcome that follows from
// `src/common/permissions.ts` (parsed from source, so the matrix can never drift from PERMS).
//
//   denied401 -> the request must be rejected with 401 (no/!valid token)
//   denied403 -> the request must be rejected with 403 (role lacks the permission)
//   ok        -> the request must succeed (2xx)
//   allowed   -> the request must not be rejected by the authorization layer (2xx/4xx allowed)
import fs from 'node:fs';
import path from 'node:path';
import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';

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

// ------------------------------------------------------------------ PERMS source of truth
const permsSource = fs.readFileSync(path.resolve('src/common/permissions.ts'), 'utf8');
const permsBlock = permsSource.match(/export const PERMS = \{([\s\S]*?)\} as const;/);
if (!permsBlock) throw new Error('could not parse PERMS from src/common/permissions.ts');
const PERMS = {};
for (const m of permsBlock[1].matchAll(/(\w+):\s*'([^']+)'/g)) PERMS[m[1]] = m[2];

const rolesBlock = permsSource.match(/const ROLE_PERMS: Record<UserRole, string\[\]> = \{([\s\S]*?)\n\};/);
if (!rolesBlock) throw new Error('could not parse ROLE_PERMS from src/common/permissions.ts');
const ROLE_PERMS = {};
for (const m of rolesBlock[1].matchAll(/\[UserRole\.(\w+)\]:\s*\[([\s\S]*?)\]/g)) {
  ROLE_PERMS[m[1].toLowerCase()] = [...m[2].matchAll(/PERMS\.(\w+)/g)].map((x) => PERMS[x[1]]);
}
function can(role, perm) {
  if (role === 'admin') return true; // can(): admin holds every permission
  return (ROLE_PERMS[role] || []).includes(perm);
}

const ROLES = ['admin', 'reception', 'doctor', 'pharmacist', 'lab', 'purchasing', 'anonymous'];

// ------------------------------------------------------------------ users
const hash = bcrypt.hashSync('Matrix#1234', 10);
for (const [uname, role] of [
  ['matrix_pharm', 'pharmacist'],
  ['matrix_lab', 'lab'],
  ['matrix_purchasing', 'purchasing'],
]) {
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active)
     VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO NOTHING`,
    [uname, hash, role],
  );
}
const tokens = {
  admin: await login('admin', 'ChangeMe!123'),
  reception: await login('reception', 'Reception#123'),
  doctor: await login('doctor', 'Demo#12345'),
  pharmacist: await login('matrix_pharm', 'Matrix#1234'),
  lab: await login('matrix_lab', 'Matrix#1234'),
  purchasing: await login('matrix_purchasing', 'Matrix#1234'),
  anonymous: undefined,
};

const stamp = Date.now();
const DATE = nextWorkday(18);

// ------------------------------------------------------------------ fixtures
const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

async function mkPatient(tag) {
  const res = await call('POST', '/api/patients', {
    token: tokens.reception,
    body: { name: `Matrix ${tag} ${stamp}`, phone: `050${String(stamp).slice(-6)}${tag.length}`, birth: '1991-02-03' },
  });
  if (res.status !== 201) throw new Error(`patient fixture failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json.id;
}
const patientId = await mkPatient('A');
const throwawayPatientId = await mkPatient('B');

const apptRes = await call('POST', '/api/appointments', {
  token: tokens.reception,
  body: { doctorId, patientId, date: DATE, time: '09:00' },
});
if (apptRes.status !== 201) throw new Error(`appointment fixture failed: ${JSON.stringify(apptRes.json)}`);
const appointmentId = apptRes.json.id;

const visitRes = await call('POST', `/api/visits/start/${appointmentId}`, { token: tokens.doctor });
if (visitRes.status !== 201) throw new Error(`visit fixture failed: ${JSON.stringify(visitRes.json)}`);
const visitId = visitRes.json.id;

const apptFull = await call('GET', `/api/appointments/${appointmentId}`, { token: tokens.admin });
const apptVersion = apptFull.json?.version ?? 1;

const invoices = await call('GET', '/api/invoices', { token: tokens.admin });
const invoiceId = (invoices.json?.items ?? invoices.json ?? []).find((i) => i.visitId === visitId)?.id;

const medRes = await call('POST', '/api/medicines', {
  token: tokens.pharmacist,
  body: { name: `Matrix Med ${stamp}`, strength: '500mg', form: 'tablet', price: 2.25, minStock: 0 },
});
if (medRes.status !== 201) throw new Error(`medicine fixture failed: ${JSON.stringify(medRes.json)}`);
const medicineId = medRes.json.id;
await call('POST', `/api/medicines/${medicineId}/batches`, {
  token: tokens.pharmacist,
  body: { lot: `M-${stamp}`, expiry: '2030-01-01', qty: 50 },
});

const rxRes = await call('POST', `/api/visits/${visitId}/rx`, {
  token: tokens.doctor,
  body: { items: [{ medicineId, units: 1, freq: 1, days: 1 }] },
});
if (rxRes.status !== 201) throw new Error(`rx fixture failed: ${JSON.stringify(rxRes.json)}`);
const rxId = rxRes.json.id;

const waitlistBody = {
  patientId,
  doctorId,
  dateFrom: DATE,
  dateTo: DATE,
  period: 'morning',
  note: 'matrix',
};
const waitlistRes = await call('POST', '/api/waitlist', { token: tokens.reception, body: waitlistBody });
if (waitlistRes.status !== 201) throw new Error(`waitlist fixture failed: ${JSON.stringify(waitlistRes.json)}`);
const waitlistId = waitlistRes.json.id;
const waitlist2Res = await call('POST', '/api/waitlist', {
  token: tokens.reception,
  body: { ...waitlistBody, patientId: throwawayPatientId },
});
const throwawayWaitlistId = waitlist2Res.json?.id;

const clinicRes = await call('POST', '/api/catalog/clinics', { token: tokens.admin, body: { name: `Matrix Clinic ${stamp}` } });
const clinicId = clinicRes.json?.id;
const clinic2Res = await call('POST', '/api/catalog/clinics', { token: tokens.admin, body: { name: `Matrix Clinic2 ${stamp}` } });
const throwawayClinicId = clinic2Res.json?.id;
const specialtyRes = await call('POST', '/api/catalog/specialties', { token: tokens.admin, body: { name: `Matrix Spec ${stamp}` } });
const specialtyId = specialtyRes.json?.id;
const nationalityRes = await call('POST', '/api/catalog/nationalities', { token: tokens.admin, body: { name: `Matrix Nat ${stamp}` } });
const nationalityId = nationalityRes.json?.id;
const serviceRes = await call('POST', '/api/catalog/services', { token: tokens.admin, body: { name: `Matrix Service ${stamp}`, price: 10 } });
const serviceId = serviceRes.json?.id;

const brand = (await call('GET', '/api/settings/brand', { token: tokens.admin })).json;
const billing = (await call('GET', '/api/settings/billing', { token: tokens.admin })).json;

// ------------------------------------------------------------------ the matrix
// perm: the permission string from src/common/permissions.ts
// roles: extra role restriction implemented inside the controller (403 even with the perm)
// expect: 'ok' (2xx) or 'allowed' (not rejected by the authorization layer)
const ROWS = [
  // --- public routes
  { method: 'GET', path: '/api/health', kind: 'public' },
  { method: 'GET', path: '/api/ready', kind: 'public' },
  { method: 'GET', path: '/api/public/doctors', kind: 'public' },
  { method: 'GET', path: '/api/public/settings', kind: 'public' },
  { method: 'POST', path: '/api/public/book', kind: 'public', body: { doctorId, date: DATE, name: 'Matrix Public', phone: '0509999999', consent: true } },
  { method: 'POST', path: '/api/auth/login', kind: 'public', body: { username: 'admin', password: 'ChangeMe!123' } },
  // --- authenticated, no permission required
  { method: 'GET', path: '/api/auth/me', kind: 'auth' },
  // --- reads
  { method: 'GET', path: '/api/catalog/clinics', perm: 'catalog.view' },
  { method: 'GET', path: '/api/catalog/specialties', perm: 'catalog.view' },
  { method: 'GET', path: '/api/catalog/nationalities', perm: 'catalog.view' },
  { method: 'GET', path: '/api/catalog/services', perm: 'catalog.view' },
  { method: 'GET', path: '/api/catalog/doctors', perm: 'catalog.view' },
  { method: 'GET', path: '/api/patients', perm: 'patient.view' },
  { method: 'GET', path: '/api/patients/duplicates', perm: 'patient.view', expect: 'allowed' },
  { method: 'GET', path: `/api/patients/${patientId}`, perm: 'patient.view' },
  { method: 'GET', path: `/api/patients/${patientId}/card`, perm: 'patient.view' },
  { method: 'GET', path: '/api/appointments', perm: 'appointment.view' },
  { method: 'GET', path: `/api/appointments/slots?doctorId=${doctorId}&date=${DATE}`, perm: 'appointment.view' },
  { method: 'GET', path: '/api/appointments/by-ref/NOSUCHREF', perm: 'appointment.view', roles: ['admin', 'reception'], expect: 'allowed' },
  { method: 'GET', path: `/api/appointments/${appointmentId}`, perm: 'appointment.view' },
  { method: 'GET', path: `/api/appointments/${appointmentId}/slip`, perm: 'appointment.view' },
  { method: 'GET', path: `/api/visits/${visitId}/rx`, perm: 'visit', expect: 'ok' },
  { method: 'GET', path: '/api/visits', perm: 'visit.list', expect: 'ok' },
  { method: 'GET', path: '/api/invoices', perm: 'billing.view' },
  { method: 'GET', path: '/api/queue/today', perm: 'queue' },
  { method: 'GET', path: '/api/waitlist', perm: 'appointment.view', roles: ['admin', 'reception'] },
  { method: 'GET', path: '/api/settings/brand', perm: 'brand.view' },
  { method: 'GET', path: '/api/settings/billing', perm: 'brand.view' },
  { method: 'GET', path: '/api/reports/daily', perm: 'billing.view' },
  { method: 'GET', path: '/api/rx', perm: 'rx', expect: 'ok' },
  { method: 'POST', path: `/api/rx/${rxId}/dispense`, perm: 'rx.dispense', expect: 'allowed', body: { items: [{ medicineId, qty: 1 }], confirmAllergy: true } },
  { method: 'POST', path: `/api/rx/${rxId}/cancel`, perm: 'rx.cancel', expect: 'allowed', body: { reason: 'matrix cancel' } },
  { method: 'GET', path: `/api/rx/${rxId}/labels`, perm: 'rx.dispense', expect: 'allowed' },
  { method: 'GET', path: `/api/rx/${rxId}/print`, perm: 'rx.print', expect: 'allowed' },
  { method: 'GET', path: '/api/interactions', perm: 'medicines', expect: 'allowed' },
  { method: 'POST', path: '/api/interactions', perm: 'manage', expect: 'allowed', body: { keyA: 'foo', keyB: 'bar', severity: 'warn' } },
  { method: 'PATCH', path: '/api/interactions/1', perm: 'manage', expect: 'allowed', body: { note: 'x' } },
  { method: 'DELETE', path: '/api/interactions/1', perm: 'manage', expect: 'allowed' },
  { method: 'GET', path: '/api/lab/tests', perm: 'labtests', expect: 'allowed' },
  { method: 'POST', path: '/api/lab/tests', perm: 'labtests.write', expect: 'allowed', body: { name: `Matrix Lab ${stamp}`, category: 'MatrixCat', kind: 'text', price: 5 } },
  { method: 'PATCH', path: '/api/lab/tests/1', perm: 'labtests.write', expect: 'allowed', body: { price: 6 } },
  { method: 'GET', path: '/api/lab/catalog', perm: 'visit', expect: 'allowed' },
  { method: 'POST', path: '/api/visits/1/lab', perm: 'visit.write', expect: 'allowed', body: { priority: 'عادي', tests: [{ testId: 1 }] } },
  { method: 'POST', path: '/api/invoices', perm: 'invoices.write', expect: 'allowed', body: { patientId: 1, items: [{ name: 'Matrix Item', price: 5, qty: 1 }] } },
  { method: 'POST', path: '/api/invoices/1/recalc', perm: 'invoices.write', expect: 'allowed' },
  { method: 'PATCH', path: '/api/invoices/1/items', perm: 'invoices.write', expect: 'allowed', body: { items: [{ name: 'Matrix Item 2', price: 6, qty: 1 }], version: 1 } },
  { method: 'GET', path: '/api/lab', perm: 'lab', expect: 'allowed' },
  { method: 'GET', path: '/api/lab/requests', perm: 'lab', expect: 'allowed' },
  { method: 'GET', path: '/api/lab/requests/1', perm: 'lab', expect: 'allowed' },
  { method: 'GET', path: `/api/visits/${visitId}/lab`, perm: 'visit', expect: 'ok' },
  { method: 'POST', path: '/api/lab/requests/1/receive', perm: 'lab', roles: ['lab'], expect: 'allowed' },
  { method: 'PATCH', path: '/api/lab/requests/1/receive', perm: 'lab', roles: ['lab'], expect: 'allowed' },
  { method: 'PATCH', path: '/api/lab/1/receive', perm: 'lab.results', roles: ['lab'], expect: 'allowed' },
  { method: 'PUT', path: '/api/lab/1/results', perm: 'lab.results', roles: ['admin'], expect: 'allowed', body: { items: [{ testId: 1, result: '14' }], version: 1 } },
  { method: 'POST', path: '/api/lab/1/approve', perm: 'lab.results', roles: ['lab'], expect: 'allowed', body: { version: 1 } },
  { method: 'PUT', path: '/api/lab/requests/1/results', perm: 'lab.results', roles: ['admin'], expect: 'allowed', body: { items: [{ testId: 1, result: '14' }], version: 1 } },
  { method: 'POST', path: '/api/lab/requests/1/approve', perm: 'lab.results', roles: ['lab'], expect: 'allowed', body: { version: 1 } },
  { method: 'GET', path: '/api/lab/1/report', perm: 'lab.print', roles: ['admin', 'doctor', 'lab'], expect: 'allowed' },
  { method: 'GET', path: '/api/lab/requests/1/report', perm: 'lab.print', roles: ['admin', 'doctor', 'lab'], expect: 'allowed' },
  { method: 'PATCH', path: '/api/lab/requests/1/cancel', perm: 'visit.write', expect: 'allowed', body: { reason: 'matrix cancel' } },
  { method: 'POST', path: '/api/lab/requests/1/cancel', perm: 'visit.write', expect: 'allowed', body: { reason: 'matrix cancel' } },
  { method: 'GET', path: '/api/medicines/summary', perm: 'medicines' },
  { method: 'GET', path: `/api/medicines/${medicineId}/batches`, perm: 'medicines' },
  { method: 'GET', path: `/api/medicines/${medicineId}/movements`, perm: 'medicines' },
  // --- writes
  { method: 'POST', path: '/api/catalog/clinics', perm: 'manage', expect: 'allowed', body: { name: `Matrix C ${stamp}` } },
  { method: 'PUT', path: `/api/catalog/clinics/${clinicId}`, perm: 'manage', expect: 'allowed', body: { name: `Matrix C ${stamp}` } },
  { method: 'DELETE', path: `/api/catalog/clinics/${throwawayClinicId}`, perm: 'manage', expect: 'allowed' },
  { method: 'POST', path: '/api/catalog/specialties', perm: 'manage', expect: 'allowed', body: { name: `Matrix S ${stamp}` } },
  { method: 'PUT', path: `/api/catalog/specialties/${specialtyId}`, perm: 'manage', expect: 'allowed', body: { name: `Matrix S ${stamp}` } },
  { method: 'POST', path: '/api/catalog/nationalities', perm: 'manage', expect: 'allowed', body: { name: `Matrix N ${stamp}` } },
  { method: 'PUT', path: `/api/catalog/nationalities/${nationalityId}`, perm: 'manage', expect: 'allowed', body: { name: `Matrix N ${stamp}` } },
  { method: 'POST', path: '/api/catalog/services', perm: 'manage', expect: 'allowed', body: { name: `Matrix Sv ${stamp}`, price: 12 } },
  { method: 'PUT', path: `/api/catalog/services/${serviceId}`, perm: 'manage', expect: 'allowed', body: { name: `Matrix Sv ${stamp}`, price: 12 } },
  { method: 'POST', path: '/api/catalog/doctors', perm: 'manage', expect: 'allowed', body: { name: `Matrix Dr ${stamp}` } },
  { method: 'POST', path: '/api/patients', perm: 'patient.edit', expect: 'allowed', body: { name: `Matrix New ${stamp}`, phone: '0508888888' } },
  { method: 'PUT', path: `/api/patients/${patientId}`, perm: 'patient.edit', expect: 'allowed', body: { name: `Matrix Updated ${stamp}` } },
  { method: 'DELETE', path: `/api/patients/${throwawayPatientId}`, perm: 'patient.edit', expect: 'allowed' },
  { method: 'POST', path: '/api/appointments', perm: 'appointment.edit', expect: 'allowed', body: { doctorId, patientId, date: DATE, time: '13:00' } },
  { method: 'PUT', path: `/api/appointments/${appointmentId}/reschedule`, perm: 'appointment.edit', expect: 'allowed', body: { date: DATE, time: '14:00', version: apptVersion } },
  { method: 'PATCH', path: `/api/appointments/${appointmentId}/status`, perm: 'appointment.edit', expect: 'allowed', body: { status: 'حضر' } },
  { method: 'POST', path: `/api/visits/start/${appointmentId}`, perm: 'visit.view', expect: 'allowed' },
  { method: 'PATCH', path: `/api/visits/${visitId}`, perm: 'visit.edit', expect: 'allowed', body: {} },
  { method: 'POST', path: `/api/visits/${visitId}/rx`, perm: 'visit.write', expect: 'allowed', body: { items: [{ medicineId, units: 1, freq: 1, days: 1 }] } },
  { method: 'POST', path: `/api/visits/${visitId}/finish`, perm: 'visit.edit', expect: 'allowed' },
  { method: 'POST', path: `/api/visits/${visitId}/reopen`, perm: 'visit.edit', expect: 'allowed' },
  { method: 'POST', path: `/api/invoices/${invoiceId}/payments`, perm: 'billing.pay', expect: 'allowed', body: { amount: 5 } },
  { method: 'POST', path: '/api/waitlist', perm: 'appointment.edit', roles: ['admin', 'reception'], expect: 'allowed', body: { patientId: throwawayPatientId, doctorId, dateFrom: DATE, dateTo: DATE, period: 'evening' } },
  { method: 'PATCH', path: `/api/waitlist/${waitlistId}`, perm: 'appointment.edit', roles: ['admin', 'reception'], expect: 'allowed', body: { note: 'matrix patch' } },
  { method: 'DELETE', path: `/api/waitlist/${throwawayWaitlistId}`, perm: 'appointment.edit', roles: ['admin', 'reception'], expect: 'allowed' },
  { method: 'PUT', path: '/api/settings/brand', perm: 'manage', expect: 'allowed', body: { name: brand.name, logo: brand.logo, open: brand.open, close: brand.close } },
  { method: 'PUT', path: '/api/settings/billing', perm: 'manage', expect: 'allowed', body: { visitServiceId: billing.visitServiceId } },
  { method: 'POST', path: '/api/admin/jobs/no-show', perm: 'manage', expect: 'allowed' },
  { method: 'POST', path: '/api/admin/jobs/expiry', perm: 'users', expect: 'allowed' },
  { method: 'POST', path: '/api/medicines', perm: 'medicines.write', expect: 'allowed', body: { name: `Matrix New Med ${stamp}`, strength: '250mg', form: 'tablet', price: 1.5, minStock: 0 } },
  { method: 'PATCH', path: `/api/medicines/${medicineId}`, perm: 'medicines.write', expect: 'allowed', body: { minStock: 1 } },
  { method: 'POST', path: `/api/medicines/${medicineId}/batches`, perm: 'medicines.write', expect: 'allowed', body: { lot: `M2-${stamp}`, expiry: '2030-01-01', qty: 1 } },
  // --- notifications
  { method: 'GET', path: '/api/notifications', perm: 'notifications', expect: 'allowed' },
  { method: 'GET', path: '/api/notifications/unread-count', perm: 'notifications', expect: 'allowed' },
  { method: 'PATCH', path: '/api/notifications/1/read', perm: 'notifications', expect: 'allowed' },
  { method: 'POST', path: '/api/notifications/read-all', perm: 'notifications', expect: 'allowed' },
  // --- logout rows run LAST: logout-all bumps the user's tokenVersion, which kills the
  //     access tokens of that role (the JwtAuthGuard compares it with the token payload).
  { method: 'POST', path: '/api/auth/logout', kind: 'auth' },
  { method: 'POST', path: '/api/auth/logout-all', kind: 'auth' },
];

// every permission used in the matrix must exist in PERMS
for (const row of ROWS) {
  if (row.perm && !Object.values(PERMS).includes(row.perm)) {
    throw new Error(`matrix row ${row.method} ${row.path} uses an unknown permission: ${row.perm}`);
  }
}

function expectedFor(row, role) {
  if (row.kind === 'public') return 'allowed';
  if (row.kind === 'auth') return role === 'anonymous' ? 'denied401' : 'ok';
  if (role === 'anonymous') return 'denied401';
  if (!can(role, row.perm)) return 'denied403';
  if (row.roles && !row.roles.includes(role)) return 'denied403';
  return row.expect ?? 'ok';
}

for (const row of ROWS) {
  for (const role of ROLES) {
    const expected = expectedFor(row, role);
    const res = await call(row.method, row.path, { token: tokens[role], body: row.body });
    const label = `${row.method} ${row.path} [${role}] -> ${expected}`;
    if (expected === 'denied401') {
      check(label, res.status === 401, `got ${res.status} ${JSON.stringify(res.json)}`);
    } else if (expected === 'denied403') {
      check(label, res.status === 403, `got ${res.status} ${JSON.stringify(res.json)}`);
    } else if (expected === 'ok') {
      check(label, res.status >= 200 && res.status < 300, `got ${res.status} ${JSON.stringify(res.json)}`);
    } else {
      // allowed: the authorization layer must not reject the request
      check(label, res.status !== 403, `got ${res.status} ${JSON.stringify(res.json)}`);
    }
  }
}

// ------------------------------------------------------------------ doctor scoping (404)
const otherDoctor = await dbQuery(`SELECT id FROM doctors WHERE id <> $1 ORDER BY id DESC LIMIT 1`, [doctorId]);
const otherDoctorId = otherDoctor.rows[0].id;
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id)
   VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`,
  ['matrix_doctor2', hash, otherDoctorId],
);
const otherDoctorToken = await login('matrix_doctor2', 'Matrix#1234');

const visitForeign = await call('GET', `/api/visits/${visitId}`, { token: otherDoctorToken });
check('foreign doctor GET visit -> 404', visitForeign.status === 404, `got ${visitForeign.status}`);
const slipForeign = await call('GET', `/api/appointments/${appointmentId}/slip`, { token: otherDoctorToken });
check('foreign doctor GET slip -> 404', slipForeign.status === 404, `got ${slipForeign.status}`);
const rxForeign = await call('POST', `/api/visits/${visitId}/rx`, {
  token: otherDoctorToken,
  body: { items: [{ medicineId, units: 1, freq: 1, days: 1 }] },
});
check('foreign doctor POST rx -> 404', rxForeign.status === 404, `got ${rxForeign.status}`);
const patientForeign = await call('GET', `/api/patients/${patientId}`, { token: otherDoctorToken });
check('foreign doctor GET unrelated patient -> 404', patientForeign.status === 404, `got ${patientForeign.status}`);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
