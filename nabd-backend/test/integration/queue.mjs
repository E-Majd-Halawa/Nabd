import { io } from 'socket.io-client';
import { call, login, clinicToday, nextWorkday, dbQuery } from '../helpers.mjs';

const BASE = process.env.BASE || 'http://localhost:3000';
const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label); failed += 1; }
}

const date = clinicToday();

// create two patients and appointments for today
const p1 = await call('POST', '/api/patients', { token: receptionToken, body: { name: 'Alice Queue', phone: '0501110001' } });
const p2 = await call('POST', '/api/patients', { token: receptionToken, body: { name: 'Bob Queue', phone: '0501110002' } });
const a1 = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId: 1, patientId: p1.json.id, date, time: '10:00', status: 'محجوز' } });
const a2 = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId: 1, patientId: p2.json.id, date, time: '09:00', status: 'محجوز' } });

// client-supplied server-owned fields are ignored on create
const spoof = await call('POST', '/api/appointments', {
  token: receptionToken,
  body: {
    doctorId: 1,
    patientId: p1.json.id,
    date: nextWorkday(16),
    time: '11:00',
    status: 'تم الحضور',
    arrivedAt: '2020-01-01T00:00:00.000Z',
    ticketNo: 999,
  },
});
check(
  'create ignores status/arrivedAt/ticketNo',
  spoof.status === 201 && spoof.json?.status === 'محجوز' && spoof.json?.arrivedAt === null && spoof.json?.ticketNo === null,
);

// arrive a2 then a1 (scheduled times differ)
await call('PATCH', `/api/appointments/${a2.json.id}/status`, { token: receptionToken, body: { status: 'تم الحضور' } });
await call('PATCH', `/api/appointments/${a1.json.id}/status`, { token: receptionToken, body: { status: 'تم الحضور' } });

const q = await call('GET', '/api/queue/today', { token: receptionToken });
check('queue -> 200', q.status === 200);
const doc = (q.json || []).find((d) => d.doctorId === 1);
check('doctor present', !!doc);
check('waiting order by arrival (a2 first)', doc?.waiting?.[0]?.apptId === a2.json.id);
// first-name only
const bodyStr = JSON.stringify(q.json);
check('family name not present', !bodyStr.includes('Queue'));

// start visit on a2 (doctors start visits; reception cannot)
const v = await call('POST', `/api/visits/start/${a2.json.id}`, { token: doctorToken });
check('visit started', v.status === 200 || v.status === 201);
const q2 = await call('GET', '/api/queue/today', { token: receptionToken });
const doc2 = (q2.json || []).find((d) => d.doctorId === 1);
check('now reflects running visit', doc2?.now?.apptId === a2.json.id);

// finish visit
await call('POST', `/api/visits/${v.json.id}/finish`, { token: doctorToken });
const q3 = await call('GET', '/api/queue/today', { token: receptionToken });
const doc3 = (q3.json || []).find((d) => d.doctorId === 1);
check('finished leaves now null for that', doc3?.now === null || doc3?.now?.apptId !== a2.json.id);
check('finished visit counted as done', (doc3?.done ?? 0) >= 1);

// role negatives: every role without queue permission is rejected
const qd = await call('GET', '/api/queue/today', { token: doctorToken });
check('doctor -> 403', qd.status === 403);
const recHash = await dbQuery(`SELECT password_hash FROM users WHERE username = 'reception'`);
for (const role of ['lab', 'pharmacist', 'purchasing']) {
  await dbQuery(
    `INSERT INTO users (username, password_hash, role, token_version, is_active)
     VALUES ($1, $2, $3, 0, true) ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [role, recHash.rows[0].password_hash, role],
  );
  const roleToken = await login(role, 'Reception#123');
  const res = await call('GET', '/api/queue/today', { token: roleToken });
  check(`${role} -> 403`, res.status === 403);
}
const anon = await call('GET', '/api/queue/today');
check('anonymous -> 401', anon.status === 401);

// connected reception socket receives queue:update on arrival
let socketEvent = null;
const nsSocket = io(BASE + '/realtime', { transports: ['websocket'], auth: { token: receptionToken } });
const received = new Promise((resolve) => {
  const timer = setTimeout(() => resolve(null), 5000);
  nsSocket.on('queue:update', (data) => {
    clearTimeout(timer);
    resolve(data);
  });
  nsSocket.on('connect_error', () => {});
});
await new Promise((resolve) => {
  nsSocket.on('connect', resolve);
  setTimeout(resolve, 1000);
});
const a3 = await call('POST', '/api/appointments', { token: receptionToken, body: { doctorId: 1, patientId: p1.json.id, date, time: '14:00', status: 'محجوز' } });
await call('PATCH', `/api/appointments/${a3.json.id}/status`, { token: receptionToken, body: { status: 'تم الحضور' } });
socketEvent = await received;
check('reception socket received queue:update', !!socketEvent);
check('queue:update doctorId', socketEvent?.doctorId === 1);
nsSocket.close();

// concurrent arrivals -> unique consecutive tickets
const tdate = nextWorkday(15);
const apptIds = [];
for (let i = 0; i < 5; i++) {
  const p = await call('POST', '/api/patients', {
    token: receptionToken,
    body: { name: `Ticket Patient ${i}`, phone: `05022200${i}0` },
  });
  const a = await call('POST', '/api/appointments', {
    token: receptionToken,
    body: { doctorId: 1, patientId: p.json.id, date: tdate, time: `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, status: 'محجوز' },
  });
  apptIds.push(a.json.id);
}
await Promise.all(
  apptIds.map((id) =>
    call('PATCH', `/api/appointments/${id}/status`, { token: receptionToken, body: { status: 'تم الحضور' } }),
  ),
);
const tickets = await dbQuery(
  `SELECT ticket_no FROM appointments WHERE date = $1 AND id = ANY($2) ORDER BY ticket_no`,
  [tdate, apptIds],
);
const nums = tickets.rows.map((r) => Number(r.ticket_no));
check('5 unique tickets', new Set(nums).size === 5);
check('tickets consecutive 1..5', JSON.stringify(nums) === JSON.stringify([1, 2, 3, 4, 5]));

console.log(`\nPassed: ${passed} Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
