import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label); failed += 1; }
}

// create waitlist entry
const create = await call('POST', '/api/waitlist', { token: receptionToken, body: { patientId: 1, doctorId: 1, dateFrom: nextWorkday(13), dateTo: nextWorkday(20), period: 'morning', note: 'test' } });
// patient 1 may not exist; create patient first
let patientId;
const p = await call('POST', '/api/patients', { token: receptionToken, body: { name: 'Wait Patient', phone: '0501112233' } });
patientId = p.json?.id;
const create2 = await call('POST', '/api/waitlist', { token: receptionToken, body: { patientId, doctorId: 1, dateFrom: nextWorkday(13), dateTo: nextWorkday(20), period: 'morning', note: 'test' } });
check('create waitlist -> 201/200', create2.status === 200 || create2.status === 201);
const entryId = create2.json?.id;

// duplicate rejection
const dup = await call('POST', '/api/waitlist', { token: receptionToken, body: { patientId, doctorId: 1, dateFrom: nextWorkday(13), dateTo: nextWorkday(20), period: 'morning', note: 'dup' } });
check('duplicate -> 409', dup.status === 409);

// role negatives
const dr = await call('POST', '/api/waitlist', { token: doctorToken, body: { patientId, dateFrom: nextWorkday(13), dateTo: nextWorkday(20) } });
check('doctor create -> 403', dr.status === 403);

// cancel appointment frees slot -> notifies
// create appointment then cancel
const date = nextWorkday(13);
const appt = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId: 1, patientId, date, time: '09:00', status: 'محجوز' } });
const apptId = appt.json?.id;
// waitlist entry covering date
const w = await call('POST', '/api/waitlist', { token: receptionToken, body: { patientId: (await call('POST', '/api/patients', { token: receptionToken, body: { name: 'Wait2', phone: '0502223344' } })).json.id, doctorId: 1, dateFrom: date, dateTo: date, period: 'morning', note: 'x' } });
const cancel = await call('PATCH', `/api/appointments/${apptId}/status`, { token: receptionToken, body: { status: 'ملغي' } });
check('cancel -> 200', cancel.status === 200);
// check notified entry exists
const list = await call('GET', '/api/waitlist?status=notified', { token: receptionToken });
check('notified entry exists', Array.isArray(list.json) && list.json.length >= 1);

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
