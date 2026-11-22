import { call, login } from '../helpers.mjs';

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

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
const baseName = `Dup Patient ${stamp}`;
const basePhone = '05' + stamp + '1';

// create first
const r1 = await call('POST', '/api/patients', {
  token: receptionToken,
  body: { name: baseName, phone: basePhone },
});
check('first create -> 201', r1.status === 201);

// strong dup (same name + phone) without force -> 409
const r2 = await call('POST', '/api/patients', {
  token: receptionToken,
  body: { name: baseName, phone: basePhone },
});
check('strong dup -> 409', r2.status === 409);
check('code duplicate_patient', r2.json && r2.json.code === 'duplicate_patient');
check('candidates present', Array.isArray(r2.json?.details?.candidates) && r2.json.details.candidates.length >= 1);

// same phone, different name -> 201 (possible only)
const r3 = await call('POST', '/api/patients', {
  token: receptionToken,
  body: { name: baseName + ' Other', phone: basePhone },
});
check('possible (same phone diff name) -> 201', r3.status === 201);

// force=true -> 201
const r4 = await call('POST', '/api/patients', {
  token: receptionToken,
  body: { name: baseName, phone: basePhone },
  // force via query
});
const r4f = await call('POST', '/api/patients?force=true', {
  token: receptionToken,
  body: { name: baseName, phone: basePhone },
});
check('force=true -> 201', r4f.status === 201);

// edit collision
const firstId = r1.json.id;
const r5 = await call('PUT', `/api/patients/${r3.json.id}`, {
  token: receptionToken,
  body: { name: baseName, phone: basePhone },
});
check('edit making collide -> 409', r5.status === 409);

// doctor cannot create
const r6 = await call('POST', '/api/patients', {
  token: doctorToken,
  body: { name: 'X', phone: '0500000000' },
});
check('doctor create -> 403', r6.status === 403);

// duplicates endpoint
const dup = await call('GET', `/api/patients/duplicates?name=${encodeURIComponent(baseName)}&mobile=${basePhone}`, {
  token: receptionToken,
});
check('duplicates endpoint -> 200', dup.status === 200);
check('strong array', Array.isArray(dup.json?.strong));
check('possible array', Array.isArray(dup.json?.possible));

// concurrency: 6 identical creates without force -> exactly one 201, five 409
const concName = `Conc ${stamp}`;
const concPhone = '05' + stamp + '9';
const tasks = Array.from({ length: 6 }, () =>
  call('POST', '/api/patients', { token: receptionToken, body: { name: concName, phone: concPhone } }),
);
const results = await Promise.all(tasks);
const ok201 = results.filter((r) => r.status === 201).length;
const ok409 = results.filter((r) => r.status === 409).length;
check('concurrent: exactly one 201', ok201 === 1);
check('concurrent: five 409', ok409 === 5);

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
