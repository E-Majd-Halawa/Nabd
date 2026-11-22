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

// seed must configure billing
const got = await call('GET', '/api/settings/billing', { token: adminToken });
check('GET billing -> 200', got.status === 200);
check('billing has numeric visitServiceId', Number.isInteger(got.json?.visitServiceId));
const originalServiceId = got.json?.visitServiceId;

const docGet = await call('GET', '/api/settings/billing', { token: doctorToken });
check('doctor GET billing -> 200', docGet.status === 200);

const recPut = await call('PUT', '/api/settings/billing', {
  token: receptionToken,
  body: { visitServiceId: originalServiceId },
});
check('reception PUT billing -> 403', recPut.status === 403);

const bad = await call('PUT', '/api/settings/billing', { token: adminToken, body: { visitServiceId: 99999999 } });
check('invalid service -> 400', bad.status === 400);
check('code service_not_found', bad.json?.code === 'service_not_found');

// switch to a new service and verify the auto-invoice uses its price
const svc = await call('POST', '/api/catalog/services', {
  token: adminToken,
  body: { name: 'Consult Test', price: '123.45' },
});
check('service created', svc.status === 201 || svc.status === 200);
const serviceId = svc.json?.id;

const put = await call('PUT', '/api/settings/billing', { token: adminToken, body: { visitServiceId: serviceId } });
check('admin PUT billing -> 200', put.status === 200);
check('billing returns new service id', put.json?.visitServiceId === serviceId);

const date = nextWorkday(17);
const p = await call('POST', '/api/patients', { token: receptionToken, body: { name: 'Billing Patient', phone: '0503330001' } });
const a = await call('POST', '/api/appointments', {
  token: receptionToken,
  body: { doctorId: 1, patientId: p.json.id, date, time: '10:00' },
});
const v = await call('POST', `/api/visits/start/${a.json.id}`, { token: doctorToken });
check('visit started', v.status === 201 || v.status === 200);
const inv = await dbQuery('SELECT total FROM invoices WHERE visit_id = $1', [v.json.id]);
check('invoice total = configured price (123.45)', inv.rows[0]?.total === '123.45');

// missing setting -> 409 and no visit/invoice is created
await dbQuery(`DELETE FROM app_settings WHERE key = 'billing'`);
const unsetGet = await call('GET', '/api/settings/billing', { token: adminToken });
check('unset GET -> null', unsetGet.json?.visitServiceId === null);
const p2 = await call('POST', '/api/patients', { token: receptionToken, body: { name: 'No Billing', phone: '0503330002' } });
const a2 = await call('POST', '/api/appointments', {
  token: receptionToken,
  body: { doctorId: 1, patientId: p2.json.id, date, time: '10:30' },
});
const v2 = await call('POST', `/api/visits/start/${a2.json.id}`, { token: doctorToken });
check('unset billing -> 409', v2.status === 409);
check('code visit_service_not_configured', v2.json?.code === 'visit_service_not_configured');
const noVisit = await dbQuery('SELECT COUNT(*)::int AS n FROM visits WHERE appt_id = $1', [a2.json.id]);
check('no visit created when unset', noVisit.rows[0]?.n === 0);
const restore = await call('PUT', '/api/settings/billing', { token: adminToken, body: { visitServiceId: originalServiceId } });
check('restore billing -> 200', restore.status === 200);

// doctor transition rights: arrival only
const p3 = await call('POST', '/api/patients', { token: receptionToken, body: { name: 'Doctor Rights', phone: '0503330003' } });
const a3 = await call('POST', '/api/appointments', {
  token: receptionToken,
  body: { doctorId: 1, patientId: p3.json.id, date, time: '11:00' },
});
const doctorCancel = await call('PATCH', `/api/appointments/${a3.json.id}/status`, {
  token: doctorToken,
  body: { status: 'ملغي' },
});
check('doctor cancel -> 400', doctorCancel.status === 400);
check('code forbidden_transition', doctorCancel.json?.code === 'forbidden_transition');
const doctorArrive = await call('PATCH', `/api/appointments/${a3.json.id}/status`, {
  token: doctorToken,
  body: { status: 'تم الحضور' },
});
check('doctor arrive -> 200', doctorArrive.status === 200);
const doctorCancelArrived = await call('PATCH', `/api/appointments/${a3.json.id}/status`, {
  token: doctorToken,
  body: { status: 'ملغي' },
});
check('doctor cancel arrived -> 400', doctorCancelArrived.status === 400);

// reception keeps full transition rights
const a4 = await call('POST', '/api/appointments', {
  token: receptionToken,
  body: { doctorId: 1, patientId: p3.json.id, date, time: '11:30' },
});
const recArrive = await call('PATCH', `/api/appointments/${a4.json.id}/status`, {
  token: receptionToken,
  body: { status: 'تم الحضور' },
});
check('reception arrive -> 200', recArrive.status === 200);
const recCancel = await call('PATCH', `/api/appointments/${a4.json.id}/status`, {
  token: receptionToken,
  body: { status: 'ملغي' },
});
check('reception cancel arrived -> 200', recCancel.status === 200);

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
