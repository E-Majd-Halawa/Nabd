import { call, login, nextWorkday } from '../helpers.mjs';

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label); failed += 1; }
}

const date = nextWorkday(12);

// public booking
const person = { name: `Online ${Date.now()}`, phone: '05' + String(Date.now()).slice(-7) };
const book = await call('POST', '/api/public/book', { body: { name: person.name, phone: person.phone, doctorId: 1, date, time: '09:00', consent: true } });
check('public book -> 201', book.status === 201);
const ref = book.json?.ref;
const apptId = typeof ref === 'number' ? ref : Number(ref);

// find appointment source online
const appt = await call('GET', `/api/appointments/${apptId}`, { token: receptionToken });
check('appointment source online', appt.json?.source === 'online');

// arrive -> 409 patient_incomplete
const arrive = await call('PATCH', `/api/appointments/${apptId}/status`, { token: receptionToken, body: { status: 'تم الحضور' } });
check('arrive online incomplete -> 409', arrive.status === 409);
check('code patient_incomplete', arrive.json?.code === 'patient_incomplete');

// get patient id from appointment
const patientId = appt.json?.patientId;
// PATCH patient to complete
const patch = await call('PUT', `/api/patients/${patientId}`, { token: receptionToken, body: { name: person.name, birth: '1990-01-01', gender: 'male', mobile: person.phone } });
check('patient patch -> 200', patch.status === 200);

// arrive now succeeds
const arrive2 = await call('PATCH', `/api/appointments/${apptId}/status`, { token: receptionToken, body: { status: 'تم الحضور' } });
check('arrive after complete -> 200', arrive2.status === 200);

// by-ref
const byref = await call('GET', `/api/appointments/by-ref/${String(ref).toUpperCase()}`, { token: receptionToken });
check('by-ref found -> 200', byref.status === 200);
check('by-ref regStatus complete', byref.json?.regStatus === 'complete');

const byrefLower = await call('GET', `/api/appointments/by-ref/${String(ref).toLowerCase()}`, { token: receptionToken });
check('by-ref lowercase works', byrefLower.status === 200);

const byrefMissing = await call('GET', `/api/appointments/by-ref/NOPE999`, { token: receptionToken });
check('by-ref not found -> 404', byrefMissing.status === 404);

const byrefDoctor = await call('GET', `/api/appointments/by-ref/${String(ref).toUpperCase()}`, { token: doctorToken });
check('by-ref doctor -> 403', byrefDoctor.status === 403);

// filters
const onlineFilter = await call('GET', `/api/appointments?source=online&limit=5`, { token: receptionToken });
check('source filter -> 200', onlineFilter.status === 200);

const badSource = await call('GET', `/api/appointments?source=foo`, { token: receptionToken });
check('bad source -> 400', badSource.status === 400);

const badReg = await call('GET', `/api/appointments?regStatus=foo`, { token: receptionToken });
check('bad regStatus -> 400', badReg.status === 400);

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
