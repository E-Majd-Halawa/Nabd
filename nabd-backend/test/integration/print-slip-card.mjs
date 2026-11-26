import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';

const BASE = process.env.BASE || 'http://localhost:3000';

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

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

// Create a second doctor + linked user for other-doctor 404 checks.
await dbQuery(`INSERT INTO doctors (id, name, clinic_id, specialty_id) VALUES (2, 'Dr. Other', NULL, NULL) ON CONFLICT (id) DO NOTHING`);
const otherHash = bcrypt.hashSync('OtherDoc#1234', 10);
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active, doctor_id)
   VALUES ('doctor_other', $1, 'doctor', 0, true, 2)
   ON CONFLICT (username) DO NOTHING`,
  [otherHash],
);
const otherDoctorToken = await login('doctor_other', 'OtherDoc#1234');

// Create a pharmacist user (none seeded).
const pharmHash = bcrypt.hashSync('Pharm#1234', 10);
await dbQuery(
  `INSERT INTO users (username, password_hash, role, token_version, is_active)
   VALUES ('pharmacist_test', $1, 'pharmacist', 0, true)
   ON CONFLICT (username) DO NOTHING`,
  [pharmHash],
);
const pharmacistToken = await login('pharmacist_test', 'Pharm#1234');

const date = nextWorkday(21);

// create a patient with address
const p = await call('POST', '/api/patients', {
  token: receptionToken,
  body: { name: 'Slip Patient', phone: '0509998881', gender: 'F', birth: '1990-01-01', address: '123 Main St' },
});
check('patient created', p.status === 201);
const patientId = p.json.id;

// create an appointment for doctor 1
const a = await call('POST', '/api/appointments', {
  token: receptionToken,
  body: { doctorId: 1, patientId, date, time: '10:00' },
});
check('appointment created', a.status === 201);
const apptId = a.json.id;

// slip as reception
const slip = await call('GET', `/api/appointments/${apptId}/slip`, { token: receptionToken });
check('reception slip -> 200', slip.status === 200);
check('clinic brand present', !!slip.json?.clinic?.name);
check('appointment.id present', slip.json?.appointment?.id === apptId);
check('appointment.status present', slip.json?.appointment?.status === 'محجوز');
check('doctor.name present', slip.json?.doctor?.name != null);
check('patient filtered (id present)', slip.json?.patient?.id === patientId);
check('reception sees address', slip.json?.patient?.address === '123 Main St');
const slipStr = JSON.stringify(slip.json);
check('no mobileNorm in slip', !slipStr.includes('mobileNorm'));
check('no nameNorm in slip', !slipStr.includes('nameNorm'));
check('no passwordHash in slip', !slipStr.includes('passwordHash'));

// doctor (own) slip
const docSlip = await call('GET', `/api/appointments/${apptId}/slip`, { token: doctorToken });
check('doctor own slip -> 200', docSlip.status === 200);
check('doctor does not see address', docSlip.json?.patient?.address === undefined);

// other doctor -> 404
const otherSlip = await call('GET', `/api/appointments/${apptId}/slip`, { token: otherDoctorToken });
check('other doctor slip -> 404', otherSlip.status === 404);

// pharmacist -> 403
const pharmSlip = await call('GET', `/api/appointments/${apptId}/slip`, { token: pharmacistToken });
check('pharmacist slip -> 403', pharmSlip.status === 403);

// anonymous -> 401
const anon = await call('GET', `/api/appointments/${apptId}/slip`);
check('anonymous slip -> 401', anon.status === 401);

// cancelled appointment slip still returns status
const cancelRes = await call('PATCH', `/api/appointments/${apptId}/status`, {
  token: receptionToken,
  body: { status: 'ملغي' },
});
check('cancelled -> 200/204', cancelRes.status === 200 || cancelRes.status === 204);
const slipCancelled = await call('GET', `/api/appointments/${apptId}/slip`, { token: receptionToken });
check('cancelled slip -> 200', slipCancelled.status === 200);
check('cancelled slip shows status', slipCancelled.json?.appointment?.status === 'ملغي');

// patient card as reception
const card = await call('GET', `/api/patients/${patientId}/card`, { token: receptionToken });
check('reception card -> 200', card.status === 200);
check('card patient filtered (id present)', card.json?.patient?.id === patientId);
check('reception sees address in card', card.json?.patient?.address === '123 Main St');
check('card appointments array', Array.isArray(card.json?.appointments));
const cardStr = JSON.stringify(card.json);
check('no mobileNorm in card', !cardStr.includes('mobileNorm'));
check('no nameNorm in card', !cardStr.includes('nameNorm'));
check('no passwordHash in card', !cardStr.includes('passwordHash'));

// admin card no norm columns
const adminCard = await call('GET', `/api/patients/${patientId}/card`, { token: adminToken });
check('admin card -> 200', adminCard.status === 200);
const adminStr = JSON.stringify(adminCard.json);
check('admin card no mobileNorm', !adminStr.includes('mobileNorm'));
check('admin card no nameNorm', !adminStr.includes('nameNorm'));

// pharmacist card field filter: only id + name (no phone, no address)
const pharmCard = await call('GET', `/api/patients/${patientId}/card`, { token: pharmacistToken });
check('pharmacist card -> 200', pharmCard.status === 200);
check('pharmacist card has id', pharmCard.json?.patient?.id === patientId);
check('pharmacist card no phone', pharmCard.json?.patient?.phone === undefined);
check('pharmacist card no address', pharmCard.json?.patient?.address === undefined);

// doctor own patient card
const docCard = await call('GET', `/api/patients/${patientId}/card`, { token: doctorToken });
check('doctor own patient card -> 200', docCard.status === 200);

// other doctor patient card -> 404
const otherCard = await call('GET', `/api/patients/${patientId}/card`, { token: otherDoctorToken });
check('other doctor patient card -> 404', otherCard.status === 404);

// upcoming appointments <= 5
check('card appointments <= 5', (card.json?.appointments || []).length <= 5);

// purchasing (no patient.view) -> 403
let purchasingToken = null;
try { purchasingToken = await login('purchasing', 'Purchasing#123'); } catch (e) { purchasingToken = null; }
if (purchasingToken) {
  const pc = await call('GET', `/api/patients/${patientId}/card`, { token: purchasingToken });
  check('purchasing card -> 403', pc.status === 403);
}

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
