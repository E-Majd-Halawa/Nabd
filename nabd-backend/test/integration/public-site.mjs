import { call, dbQuery, login, nextWorkday, uniquePerson } from '../helpers.mjs';

// Public marketing/booking site contract:
//   GET  /api/public/doctors -> real specialties/doctors/services + clinic hours
//   POST /api/public/book    -> legacy site payload persists an online appointment
// The seed has no specialties, so this test creates one real row and reads it back.

let passed = 0;
let failed = 0;
function check(label, cond, detail = '') {
  if (cond) {
    console.log('  PASS:', label);
    passed += 1;
  } else {
    console.log('  FAIL:', label, detail);
    failed += 1;
  }
}

const stamp = Date.now();
const specName = `Site Specialty ${stamp}`;
const doctorName = `Dr Site ${stamp}`;

const spec = await dbQuery(`INSERT INTO specialties (name) VALUES ($1) RETURNING id`, [specName]);
const specId = spec.rows[0].id;
const doc = await dbQuery(
  `INSERT INTO doctors (name, clinic_id, specialty_id) VALUES ($1, NULL, $2) RETURNING id`,
  [doctorName, specId],
);
const doctorId = doc.rows[0].id;

// ------------------------------------------------------------------ public data
const doctorsRes = await call('GET', '/api/public/doctors');
check('GET /api/public/doctors -> 200', doctorsRes.status === 200, String(doctorsRes.status));
check('public doctors ok flag', doctorsRes.json?.ok === true, JSON.stringify(doctorsRes.json));
check('public doctors list', Array.isArray(doctorsRes.json?.doctors), JSON.stringify(doctorsRes.json));
check('public specialties list', Array.isArray(doctorsRes.json?.specialties), JSON.stringify(doctorsRes.json));
check('public services list', Array.isArray(doctorsRes.json?.services), JSON.stringify(doctorsRes.json));

const publicSpec = (doctorsRes.json?.specialties || []).find((s) => s.id === specId);
check('real specialty returned', publicSpec?.name === specName, JSON.stringify(publicSpec));
const publicDoctor = (doctorsRes.json?.doctors || []).find((d) => d.id === doctorId);
check('real doctor returned', publicDoctor?.name === doctorName, JSON.stringify(publicDoctor));
check('doctor specialty resolved', publicDoctor?.specialty === specName, JSON.stringify(publicDoctor));
check(
  'clinic hours are integers',
  Number.isInteger(doctorsRes.json?.site?.open) && Number.isInteger(doctorsRes.json?.site?.close),
  JSON.stringify(doctorsRes.json?.site),
);

// ------------------------------------------------------------------ public booking
const person = uniquePerson();
const date = nextWorkday(15);
const book = await call('POST', '/api/public/book', {
  body: {
    name: person.name,
    mobile: person.phone,
    deptAr: specName,
    doctorAr: doctorName,
    date,
    period: 'morning',
    note: 'public site test',
    consent: true,
  },
});
check('legacy public booking -> 201', book.status === 201, `${book.status} ${JSON.stringify(book.json)}`);
check('legacy booking ok', book.json?.ok === true, JSON.stringify(book.json));
check('legacy booking doctor matched', book.json?.doctor === doctorName, JSON.stringify(book.json));
check('legacy booking date honoured', book.json?.date === date, JSON.stringify(book.json));
check('legacy booking is morning', Number(String(book.json?.time).slice(0, 2)) < 12, JSON.stringify(book.json));

const appt = await dbQuery(
  `SELECT id, doctor_id, date, time, source, status, active FROM appointments WHERE id = $1`,
  [book.json?.ref],
);
const row = appt.rows[0];
check('appointment persisted', !!row, JSON.stringify(appt.rows));
check('appointment source online', row?.source === 'online', JSON.stringify(row));
check('appointment status booked', row?.status === 'محجوز', JSON.stringify(row));
check('appointment active', row?.active === true, JSON.stringify(row));
check('appointment doctor persisted', row?.doctor_id === doctorId, JSON.stringify(row));

// ------------------------------------------------------------------ admin/reception visibility
const reception = await login('reception', 'Reception#123');
const list = await call('GET', '/api/appointments?source=online&limit=500', { token: reception });
check('reception online list -> 200', list.status === 200, String(list.status));
const items = Array.isArray(list.json) ? list.json : list.json?.items;
check(
  'new booking appears in reception list',
  Array.isArray(items) && items.some((a) => a.id === book.json?.ref),
  JSON.stringify(items).slice(0, 300),
);

// ------------------------------------------------------------------ validation stays strict
const bad = await call('POST', '/api/public/book', {
  body: { name: person.name, mobile: person.phone, doctorId, date: 'not-a-date', time: '09:00', consent: true },
});
check('canonical invalid date -> 409 noslot', bad.status === 409 && bad.json?.error === 'noslot', JSON.stringify(bad.json));

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
