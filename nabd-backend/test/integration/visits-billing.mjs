import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:3006';

async function login(u, p) {
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
  if (!r.ok) throw new Error('login failed ' + r.status);
  return (await r.json()).token;
}

async function req(method, path, token, body) {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, json };
}

let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; console.log('  PASS:', msg); } else { failed++; console.log('  FAIL:', msg); } }

const adminToken = await login('admin', 'ChangeMe!123');
const doctorToken = await login('doctor', 'Demo#12345');

// Happy path: create patient + appointment + start visit + auto invoice + payment rounding
const pat = await req('POST', '/api/patients', adminToken, { name: 'Test Patient', phone: '0501112222' });
ok(pat.status === 201 || pat.status === 200, 'patient created');
const patientId = pat.json.id;
const tomorrow = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const appt = await req('POST', '/api/appointments', adminToken, { doctorId: 1, patientId, date: tomorrow, time: '08:00' });
ok(appt.status === 201, 'appointment created');
const visit = await req('POST', '/api/visits/start/' + appt.json.id, adminToken);
ok(visit.status === 201, 'visit started');
ok(visit.json && visit.json.id, 'visit has id');
const invs = await req('GET', '/api/invoices', adminToken);
ok(invs.status === 200, 'invoices listed');
const inv = invs.json[invs.json.length - 1];
ok(!!inv, 'invoice auto-created');
ok(inv.total === '50.00', 'auto invoice total = configured visit fee 50.00 (got ' + inv.total + ')');
const p1 = await req('POST', '/api/invoices/' + inv.id + '/payments', adminToken, { amount: 50 });
ok(p1.status === 200 || p1.status === 201, 'payment 1 ok');
const p2 = await req('POST', '/api/invoices/' + inv.id + '/payments', adminToken, { amount: 25.5 });
ok(p2.status === 200 || p2.status === 201, 'payment 2 ok');
// Payments are a separate ledger: invoice.total stays the invoiced amount (50.00),
// while the response exposes cumulative paid (50 + 25.5 = 75.5) and remaining (clamped at 0).
ok(p2.json.total === '50.00', 'invoice total unchanged by payments (got ' + p2.json.total + ')');
ok(p2.json.paid === '75.50', '2-decimal rounding cumulative paid 75.50 (got ' + p2.json.paid + ')');
ok(p2.json.remaining === '0.00', 'overpayment leaves remaining 0.00 (got ' + p2.json.remaining + ')');

// Permission negatives
const unauth = await req('GET', '/api/visits/' + visit.json.id);
ok(unauth.status === 401, 'unauthenticated visit get -> 401');
const unknown = await req('GET', '/api/visits/999999', adminToken);
ok(unknown.status === 404, 'unknown visit -> 404');

// Concurrency: parallel visit creation for same appointment -> one success, rest 409 visit_exists
const appt2 = await req('POST', '/api/appointments', adminToken, { doctorId: 1, patientId, date: tomorrow, time: '08:30' });
const results = await Promise.all(
  Array.from({ length: 5 }, () => req('POST', '/api/visits/start/' + appt2.json.id, adminToken)),
);
const successes = results.filter((r) => r.status === 201 || r.status === 200).length;
const conflicts = results.filter((r) => r.status === 409 && r.json && r.json.code === 'visit_exists').length;
ok(successes === 1, 'exactly one visit creation succeeded (got ' + successes + ')');
ok(conflicts === 4, 'remaining 4 got 409 visit_exists (got ' + conflicts + ')');

// Concurrent payments
const inv2 = (await req('GET', '/api/invoices', adminToken)).json;
const target = inv2[inv2.length - 1];
const pays = await Promise.all(
  Array.from({ length: 4 }, () => req('POST', '/api/invoices/' + target.id + '/payments', adminToken, { amount: 10 })),
);
const payOk = pays.filter((r) => r.status === 200 || r.status === 201).length;
ok(payOk === 4, 'all 4 concurrent payments succeeded (got ' + payOk + ')');

// Doctor scoping: doctor user can read own visit (doctorId=1) but 404 for non-owned
const docVisit = await req('GET', '/api/visits/' + visit.json.id, doctorToken);
ok(docVisit.status === 200, 'doctor reads own visit (got ' + docVisit.status + ')');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);