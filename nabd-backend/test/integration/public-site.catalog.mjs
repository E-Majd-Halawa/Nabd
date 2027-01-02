import { call, dbQuery, login, nextWorkday, uniquePerson } from '../helpers.mjs';

// Public site ↔ real backend catalog:
//   - `GET /api/public/doctors` returns the real active clinics/specialties/doctors
//   - `POST /api/public/book` resolves both clinic names and specialty names
//   - an inactive doctor is never exposed or selected
//   - the created appointment is visible to reception with the matching doctor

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

const admin = await login('admin', 'ChangeMe!123');
const reception = await login('reception', 'Reception#123');
const stamp = Date.now();
const clinicName = `Site Clinic ${stamp}`;
const specialtyName = `Site Specialty ${stamp}`;
const specialtyNameEn = `Site Specialty EN ${stamp}`;
const updatedSpecialtyNameEn = `Site Specialty EN Updated ${stamp}`;
const doctorName = `Site Doctor ${stamp}`;
const hiddenName = `Site Hidden ${stamp}`;
const serviceName = `Site Service ${stamp}`;
const serviceNameEn = `Site Service EN ${stamp}`;
const serviceDesc = `وصف الخدمة ${stamp}`;
const serviceDescEn = `Service description ${stamp}`;
const hiddenServiceName = `Hidden Service ${stamp}`;

const clinicRes = await call('POST', '/api/catalog/clinics', {
  token: admin,
  body: { name: clinicName, active: true },
});
check('create clinic -> 201', clinicRes.status === 201, `${clinicRes.status} ${JSON.stringify(clinicRes.json)}`);
const clinicId = clinicRes.json?.id;

const specialtyRes = await call('POST', '/api/catalog/specialties', {
  token: admin,
  body: { id: 999999999, name: specialtyName, nameEn: specialtyNameEn },
});
check('create specialty -> 201', specialtyRes.status === 201, `${specialtyRes.status} ${JSON.stringify(specialtyRes.json)}`);
check('specialty create ignores raw id', specialtyRes.json?.id !== 999999999, JSON.stringify(specialtyRes.json));
check(
  'specialty nameEn persisted on create',
  specialtyRes.json?.nameEn === specialtyNameEn,
  JSON.stringify(specialtyRes.json),
);
const specialtyId = specialtyRes.json?.id;

const doctorRes = await call('POST', '/api/catalog/doctors', {
  token: admin,
  body: { name: doctorName, clinicId, specialtyId, active: true },
});
check('create active doctor -> 201', doctorRes.status === 201, `${doctorRes.status} ${JSON.stringify(doctorRes.json)}`);
const doctorId = doctorRes.json?.id;

const hiddenRes = await call('POST', '/api/catalog/doctors', {
  token: admin,
  body: { name: hiddenName, clinicId, specialtyId, active: false },
});
check('create inactive doctor -> 201', hiddenRes.status === 201, `${hiddenRes.status} ${JSON.stringify(hiddenRes.json)}`);
const hiddenId = hiddenRes.json?.id;

const serviceRes = await call('POST', '/api/catalog/services', {
  token: admin,
  body: {
    name: serviceName,
    price: 120,
    showOnSite: true,
    specialtyId,
    nameEn: serviceNameEn,
    icon: '🦷',
    desc: serviceDesc,
    descEn: serviceDescEn,
  },
});
check('create published service -> 201', serviceRes.status === 201, `${serviceRes.status} ${JSON.stringify(serviceRes.json)}`);
const serviceId = serviceRes.json?.id;

const hiddenServiceRes = await call('POST', '/api/catalog/services', {
  token: admin,
  body: { name: hiddenServiceName, price: 80, showOnSite: false, specialtyId },
});
check('create hidden service -> 201', hiddenServiceRes.status === 201, `${hiddenServiceRes.status} ${JSON.stringify(hiddenServiceRes.json)}`);
const hiddenServiceId = hiddenServiceRes.json?.id;

// ------------------------------------------------------------------ public payload
const pub = await call('GET', '/api/public/doctors');
check('GET /api/public/doctors -> 200', pub.status === 200, String(pub.status));
check('public payload ok', pub.json?.ok === true, JSON.stringify(pub.json).slice(0, 200));

const publicClinic = (pub.json?.clinics || []).find((c) => c.id === clinicId);
check('real clinic returned', publicClinic?.name === clinicName, JSON.stringify(publicClinic));
const publicSpec = (pub.json?.specialties || []).find((s) => s.id === specialtyId);
check('real specialty returned', publicSpec?.name === specialtyName, JSON.stringify(publicSpec));
check(
  'specialty nameEn returned publicly',
  publicSpec?.nameEn === specialtyNameEn,
  JSON.stringify(publicSpec),
);
const publicDoctor = (pub.json?.doctors || []).find((d) => d.id === doctorId);
check('real active doctor returned', publicDoctor?.name === doctorName, JSON.stringify(publicDoctor));
check('doctor clinic resolved', publicDoctor?.clinic === clinicName, JSON.stringify(publicDoctor));
check('doctor specialty resolved', publicDoctor?.specialty === specialtyName, JSON.stringify(publicDoctor));
check('doctor is active', publicDoctor?.active === true, JSON.stringify(publicDoctor));
const hidden = (pub.json?.doctors || []).find((d) => d.id === hiddenId);
check('inactive doctor excluded', hidden === undefined, JSON.stringify(hidden));

const publicService = (pub.json?.services || []).find((s) => s.id === serviceId);
check('published service returned', publicService?.name === serviceName, JSON.stringify(publicService));
check('service nameEn returned', publicService?.nameEn === serviceNameEn, JSON.stringify(publicService));
check('service icon returned', publicService?.icon === '🦷', JSON.stringify(publicService));
check('service desc returned', publicService?.desc === serviceDesc, JSON.stringify(publicService));
check('service descEn returned', publicService?.descEn === serviceDescEn, JSON.stringify(publicService));
check('service specialty resolved', publicService?.specialty === specialtyName, JSON.stringify(publicService));
const hiddenService = (pub.json?.services || []).find((s) => s.id === hiddenServiceId);
check('hidden service excluded', hiddenService === undefined, JSON.stringify(hiddenService));

// ------------------------------------------------------------------ specialty nameEn update
const specialtyUpdate = await call('PUT', `/api/catalog/specialties/${specialtyId}`, {
  token: admin,
  body: { id: 999999999, nameEn: updatedSpecialtyNameEn },
});
check(
  'specialty update nameEn -> 200',
  specialtyUpdate.status === 200 && specialtyUpdate.json?.id === specialtyId,
  `${specialtyUpdate.status} ${JSON.stringify(specialtyUpdate.json)}`,
);
check(
  'specialty update persists nameEn',
  specialtyUpdate.json?.nameEn === updatedSpecialtyNameEn,
  JSON.stringify(specialtyUpdate.json),
);
check(
  'specialty update keeps name',
  specialtyUpdate.json?.name === specialtyName,
  JSON.stringify(specialtyUpdate.json),
);
const pubAfterSpecUpdate = await call('GET', '/api/public/doctors');
const publicSpecUpdated = (pubAfterSpecUpdate.json?.specialties || []).find((s) => s.id === specialtyId);
check(
  'public specialty nameEn follows update',
  publicSpecUpdated?.nameEn === updatedSpecialtyNameEn,
  JSON.stringify(publicSpecUpdated),
);

// ------------------------------------------------------------------ booking by clinic name
const person = uniquePerson();
const date = nextWorkday(20);
const book = await call('POST', '/api/public/book', {
  body: {
    name: person.name,
    mobile: person.phone,
    deptAr: clinicName,
    doctorAr: '',
    date,
    period: 'morning',
    note: 'clinic resolution',
    consent: true,
  },
});
check('clinic booking -> 201', book.status === 201, `${book.status} ${JSON.stringify(book.json)}`);
check('clinic booking ok', book.json?.ok === true, JSON.stringify(book.json));
check('clinic booking doctor matched', book.json?.doctor === doctorName, JSON.stringify(book.json));
check('clinic booking clinic matched', book.json?.clinic === clinicName, JSON.stringify(book.json));
check('clinic booking date honoured', book.json?.date === date, JSON.stringify(book.json));
check('clinic booking is morning', Number(String(book.json?.time).slice(0, 2)) < 12, JSON.stringify(book.json));

const appt = await dbQuery(`SELECT doctor_id, date, time, source, status, active FROM appointments WHERE id = $1`, [book.json?.ref]);
const row = appt.rows[0];
check('appointment persisted', !!row, JSON.stringify(appt.rows));
check('appointment doctor persisted', row?.doctor_id === doctorId, JSON.stringify(row));
check('appointment source online', row?.source === 'online', JSON.stringify(row));
check('appointment status booked', row?.status === 'محجوز', JSON.stringify(row));
check('appointment active', row?.active === true, JSON.stringify(row));

const docRow = await dbQuery(`SELECT clinic_id FROM doctors WHERE id = $1`, [doctorId]);
check('doctor clinic persisted', docRow.rows[0]?.clinic_id === clinicId, JSON.stringify(docRow.rows));

// ------------------------------------------------------------------ booking by specialty, never an inactive doctor
const person2 = uniquePerson();
const book2 = await call('POST', '/api/public/book', {
  body: {
    name: person2.name,
    mobile: person2.phone,
    deptAr: specialtyName,
    doctorAr: hiddenName,
    date,
    period: 'morning',
    consent: true,
  },
});
check('specialty booking -> 201', book2.status === 201, `${book2.status} ${JSON.stringify(book2.json)}`);
check('specialty booking avoids inactive doctor', book2.json?.doctor === doctorName, JSON.stringify(book2.json));

// ------------------------------------------------------------------ reception visibility
const list = await call('GET', '/api/appointments?source=online&limit=500', { token: reception });
check('reception online list -> 200', list.status === 200, String(list.status));
const items = Array.isArray(list.json) ? list.json : list.json?.items;
const listed = Array.isArray(items) ? items.find((a) => a.id === book.json?.ref) : undefined;
check('booking appears in reception list', !!listed, JSON.stringify(items).slice(0, 300));
check('reception row doctor matches', listed?.doctorId === doctorId, JSON.stringify(listed));

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
