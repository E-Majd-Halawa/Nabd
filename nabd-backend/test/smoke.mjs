import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:3000';

async function login(u, p) {
  const r = await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: u, password: p }),
  });
  if (!r.ok) throw new Error('login failed ' + r.status);
  return (await r.json()).token;
}

async function req(method, path, token, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, json, headers: r.headers };
}

let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; console.log('  PASS:', msg); } else { failed++; console.log('  FAIL:', msg); } }

const adminToken = await login('admin', 'ChangeMe!123');
const doctorToken = await login('doctor', 'Demo#12345');

// 1. login contract
ok(!!adminToken, 'admin login returns token');
// 2. /auth/me
const me = await req('GET', '/api/auth/me', adminToken);
ok(me.status === 200, 'GET /auth/me -> 200');
// 3. unauthenticated -> 401
const unauth = await req('GET', '/api/auth/me');
ok(unauth.status === 401, 'unauthenticated /auth/me -> 401');
// 4. health/ready
const health = await req('GET', '/api/health');
ok(health.status === 200, 'GET /api/health -> 200');
const ready = await req('GET', '/api/ready');
ok(ready.status === 200, 'GET /api/ready -> 200');
// 5. catalog doctors (public)
const docs = await req('GET', '/api/public/doctors');
ok(docs.status === 200, 'GET /api/public/doctors -> 200');
// 6. create patient
const pat = await req('POST', '/api/patients', adminToken, { name: 'Smoke Patient', phone: '0507778888' });
ok(pat.status === 201 || pat.status === 200, 'patient created');
const patientId = pat.json?.id;
// 7. create appointment
const tomorrow = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
const appt = await req('POST', '/api/appointments', adminToken, { doctorId: 1, patientId, date: tomorrow, time: '10:00' });
ok(appt.status === 201, 'appointment created');
// 8. start visit
const visit = await req('POST', '/api/visits/start/' + appt.json.id, adminToken);
ok(visit.status === 201, 'visit started');
// 9. invoice auto-created
const invs = await req('GET', '/api/invoices', adminToken);
ok(invs.status === 200, 'invoices listed');
const inv = invs.json && invs.json[invs.json.length - 1];
ok(!!inv, 'invoice auto-created');
// 10. payment
const pay = await req('POST', '/api/invoices/' + inv.id + '/payments', adminToken, { amount: 10 });
ok(pay.status === 200 || pay.status === 201, 'payment ok');
// 11. permission negative: doctor cannot billing pay (403)
const docPay = await req('POST', '/api/invoices/' + inv.id + '/payments', doctorToken, { amount: 5 });
ok(docPay.status === 403, 'doctor billing pay -> 403');
// 12. unknown visit -> 404
const unknown = await req('GET', '/api/visits/999999', adminToken);
ok(unknown.status === 404, 'unknown visit -> 404');
// 13. doctor scoping: doctor reads own visit
const docVisit = await req('GET', '/api/visits/' + visit.json.id, doctorToken);
ok(docVisit.status === 200, 'doctor reads own visit');
// 14. settings brand get (auth)
const brand = await req('GET', '/api/settings/brand', adminToken);
ok(brand.status === 200, 'GET /api/settings/brand -> 200');
// 15. public settings (no auth)
const pub = await req('GET', '/api/public/settings');
ok(pub.status === 200, 'GET /api/public/settings -> 200');
// 16. appointments pagination legacy returns array
const legacy = await req('GET', '/api/appointments', adminToken);
ok(Array.isArray(legacy.json), 'legacy appointments returns array');
// 17. appointments pagination envelope
const paged = await req('GET', '/api/appointments?limit=5', adminToken);
ok(paged.json && Array.isArray(paged.json.items), 'paginated appointments returns items');
// 18. refresh cookie present
const lr = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'ChangeMe!123' }) });
const sc = lr.headers.get('set-cookie') || '';
ok(sc.includes('nabd_rt='), 'login sets nabd_rt cookie');
// 19. public book
const book = await req('POST', '/api/public/book', null, { name: 'Smoke Booker', phone: '0501234567', doctorId: 1, date: tomorrow, time: '10:30', consent: true });
ok(book.status === 201, 'public book -> 201');
// 20. concurrency: 3 concurrent visits for same appt -> one success
const appt2 = await req('POST', '/api/appointments', adminToken, { doctorId: 1, patientId, date: tomorrow, time: '08:30' });
const conc = await Promise.all(Array.from({ length: 3 }, () => req('POST', '/api/visits/start/' + appt2.json.id, adminToken)));
const succ = conc.filter((r) => r.status === 201 || r.status === 200).length;
ok(succ === 1, 'concurrent visit creation: exactly one success (got ' + succ + ')');
// 21. slots endpoint
const slots = await req('GET', '/api/appointments/slots?doctorId=1&date=' + tomorrow, adminToken);
ok(Array.isArray(slots.json), 'slots returns array');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
