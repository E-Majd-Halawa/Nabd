// Security regression tests for the audit pass:
// - appointment read/write IDOR (doctor scoping -> 404)
// - patient create mass-assignment is ignored
// - public booking / slots reject malformed date/time/doctorId cleanly
// - medical-document create is visit-scoped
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

const stamp = Date.now();
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');
const doctorRow = await dbQuery(`SELECT doctor_id FROM users WHERE username = 'doctor'`);
const doctorId = doctorRow.rows[0].doctor_id;

// A second doctor account that owns none of the records below.
const hash = bcrypt.hashSync('Role#1234', 10);
const foreignDoc = await dbQuery(
  `INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, NULL) RETURNING id`,
  [`Dr SecForeign ${stamp}`],
);
const foreignDoctorId = foreignDoc.rows[0].id;
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id)
   VALUES ($1, $2, 'doctor', 0, true, $3) ON CONFLICT (username) DO NOTHING`,
  [`sec_doc_${stamp}`, hash, foreignDoctorId],
);
const foreignToken = await login(`sec_doc_${stamp}`, 'Role#1234');

const DATE = nextWorkday(90);

// ---------------------------------------------------------------- fixtures
const patient = await call('POST', '/api/patients', {
  token: receptionToken,
  body: { name: `Sec Patient ${stamp}`, phone: `056${String(stamp).slice(-7)}` },
});
check('fixture patient created', patient.status === 201, JSON.stringify(patient.json));
const patientId = patient.json.id;

const appt = await call('POST', '/api/appointments', {
  token: receptionToken,
  body: { doctorId, patientId, date: DATE, time: '11:00' },
});
check('fixture appointment created', appt.status === 201, JSON.stringify(appt.json));
const appointmentId = appt.json.id;
const apptVersion = appt.json.version;

// ---------------------------------------------------------------- appointment IDOR
const foreignGet = await call('GET', `/api/appointments/${appointmentId}`, { token: foreignToken });
check('foreign doctor GET appointment -> 404', foreignGet.status === 404, `got ${foreignGet.status}`);

const foreignReschedule = await call('PUT', `/api/appointments/${appointmentId}/reschedule`, {
  token: foreignToken,
  body: { date: DATE, time: '11:30', version: apptVersion },
});
check('foreign doctor reschedule -> 404', foreignReschedule.status === 404, `got ${foreignReschedule.status}`);

const foreignStatus = await call('PATCH', `/api/appointments/${appointmentId}/status`, {
  token: foreignToken,
  body: { status: 'تم الحضور' },
});
check('foreign doctor status -> 404', foreignStatus.status === 404, `got ${foreignStatus.status}`);

const ownerGet = await call('GET', `/api/appointments/${appointmentId}`, { token: doctorToken });
check('owner doctor GET appointment -> 200', ownerGet.status === 200, `got ${ownerGet.status}`);

const foreignTimeline = await call('GET', `/api/patients/${patientId}/timeline`, { token: foreignToken });
check('foreign doctor patient timeline -> 404', foreignTimeline.status === 404, `got ${foreignTimeline.status}`);

const ownerTimeline = await call('GET', `/api/patients/${patientId}/timeline`, { token: doctorToken });
check('owner doctor patient timeline -> 200', ownerTimeline.status === 200, `got ${ownerTimeline.status}`);

// ---------------------------------------------------------------- fail-closed doctor scope (null doctor_id)
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id)
   VALUES ($1, $2, 'doctor', 0, true, NULL) ON CONFLICT (username) DO NOTHING`,
  [`sec_nodoc_${stamp}`, hash],
);
const nodocToken = await login(`sec_nodoc_${stamp}`, 'Role#1234');

const nodocPatients = await call('GET', '/api/patients', { token: nodocToken });
check(
  'doctor without doctor_id sees no patients',
  nodocPatients.status === 200 && (nodocPatients.json?.items || []).length === 0,
  JSON.stringify(nodocPatients.json),
);

const nodocAppt = await call('GET', `/api/appointments/${appointmentId}`, { token: nodocToken });
check('doctor without doctor_id GET appointment -> 404', nodocAppt.status === 404, `got ${nodocAppt.status}`);

const startedVisit = await call('POST', `/api/visits/start/${appointmentId}`, { token: doctorToken });
check('fixture visit started', startedVisit.status === 201, JSON.stringify(startedVisit.json));
const startedVisitId = startedVisit.json.id;

const nodocVisit = await call('GET', `/api/visits/${startedVisitId}`, { token: nodocToken });
check('doctor without doctor_id GET visit -> 404', nodocVisit.status === 404, `got ${nodocVisit.status}`);

// ---------------------------------------------------------------- notification read is role-scoped
const ownNotif = await dbQuery(
  `INSERT INTO notifications (type, target_role, payload, is_read) VALUES ('low_stock', 'doctor', '{}'::jsonb, false) RETURNING id`,
);
const ownNotifId = ownNotif.rows[0].id;
await call('PATCH', `/api/notifications/${ownNotifId}/read`, { token: doctorToken });
const ownNotifRow = await dbQuery(`SELECT is_read FROM notifications WHERE id = $1`, [ownNotifId]);
check('doctor marks own-role notification read', ownNotifRow.rows[0]?.is_read === true, JSON.stringify(ownNotifRow.rows[0]));

const foreignNotif = await dbQuery(
  `INSERT INTO notifications (type, target_role, payload, is_read) VALUES ('low_stock', 'pharmacist', '{}'::jsonb, false) RETURNING id`,
);
const foreignNotifId = foreignNotif.rows[0].id;
await call('PATCH', `/api/notifications/${foreignNotifId}/read`, { token: doctorToken });
const foreignNotifRow = await dbQuery(`SELECT is_read FROM notifications WHERE id = $1`, [foreignNotifId]);
check(
  'doctor cannot mark another role notification read',
  foreignNotifRow.rows[0]?.is_read === false,
  JSON.stringify(foreignNotifRow.rows[0]),
);

// ---------------------------------------------------------------- patient mass assignment
const hijack = await call('POST', '/api/patients', {
  token: receptionToken,
  body: {
    id: patientId,
    version: 999,
    regStatus: 'complete',
    createdAt: '2000-01-01T00:00:00Z',
    name: `Sec Hijack ${stamp}`,
    phone: `057${String(stamp).slice(-7)}`,
  },
});
check('mass-assignment POST creates a new row (201)', hijack.status === 201, JSON.stringify(hijack.json));
check('mass-assignment ignored supplied id', hijack.json?.id !== patientId, `got ${hijack.json?.id}`);
const original = await dbQuery(`SELECT name, reg_status FROM patients WHERE id = $1`, [patientId]);
check('existing patient row unchanged', original.rows[0].name === `Sec Patient ${stamp}`, JSON.stringify(original.rows[0]));
check('existing patient reg_status unchanged', original.rows[0].reg_status === 'incomplete', JSON.stringify(original.rows[0]));
const hijackRow = await dbQuery(`SELECT id, reg_status FROM patients WHERE id = $1`, [hijack.json.id]);
check('server computed reg_status (incomplete)', hijackRow.rows[0]?.reg_status === 'incomplete', JSON.stringify(hijackRow.rows[0]));

// ---------------------------------------------------------------- public booking / slots validation
const badBookingDate = await call('POST', '/api/public/book', {
  body: { name: 'Sec Booking', phone: '0501234567', doctorId, date: 'not-a-date', time: '09:00', consent: true },
});
check('booking invalid date -> 409 noslot', badBookingDate.status === 409 && badBookingDate.json?.error === 'noslot', JSON.stringify(badBookingDate.json));

const badBookingTime = await call('POST', '/api/public/book', {
  body: { name: 'Sec Booking', phone: '0501234568', doctorId, date: DATE, time: '99:99', consent: true },
});
check('booking invalid time -> 409 noslot', badBookingTime.status === 409 && badBookingTime.json?.error === 'noslot', JSON.stringify(badBookingTime.json));

const badSlots = await call('GET', '/api/appointments/slots?doctorId=abc&date=' + DATE, { token: receptionToken });
check('slots invalid doctorId -> 400', badSlots.status === 400, `got ${badSlots.status}`);

// ---------------------------------------------------------------- drug interaction validation
const adminToken = await login('admin', 'ChangeMe!123');
const badInteraction = await call('POST', '/api/interactions', {
  token: adminToken,
  body: { keyA: '  ', keyB: '', severity: 'warn' },
});
check('interaction with blank keys -> 400', badInteraction.status === 400, `got ${badInteraction.status}`);

const okInteraction = await call('POST', '/api/interactions', {
  token: adminToken,
  body: { keyA: `secA_${stamp}`, keyB: `secB_${stamp}`, severity: 'severe', note: 'sec note' },
});
check('valid interaction created', okInteraction.status === 201, JSON.stringify(okInteraction.json));

const dupInteraction = await call('POST', '/api/interactions', {
  token: adminToken,
  body: { keyA: `secB_${stamp}`, keyB: `secA_${stamp}`, severity: 'warn' },
});
check('duplicate interaction pair -> 409', dupInteraction.status === 409, `got ${dupInteraction.status}`);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
