'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { open } = require('../store');
const { createApp } = require('../app');
const { FakeIO } = require('../testutil/fakeio');

async function boot() {
  const store = open(), io = new FakeIO();
  const app = createApp({ store, io, root: path.resolve(__dirname, '..', '..') });
  const server = http.createServer(app.handler); await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const inbox = {};     // لكل «جهاز»: ما وصله من أحداث
  const device = (name, ctx) => {
    inbox[name] = [];
    const sock = io.connect(ctx, (ev, p) => inbox[name].push([ev, p])); app.onConnection(sock);
    const h = { 'content-type': 'application/json', 'x-role': ctx.role, 'x-doctor-id': ctx.doctorId || '', 'x-client-id': name };
    const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };
    return { call, got: ev => inbox[name].filter(x => x[0] === ev).map(x => x[1]) };
  };
  return { store, device, base, close: () => server.close() };
}
const appt = (o = {}) => Object.assign({ patient: 1, doctor: 1, date: '2026-11-10', time: '09:00', status: 'محجوز' }, o);

test('الحجز: 20 طلباً متزامناً لنفس الفتحة عبر HTTP → واحد 201 والباقي 409 SLOT_TAKEN', async () => {
  const t = await boot(); const rec = t.device('rec1', { role: 'reception' });
  const res = await Promise.all(Array.from({ length: 20 }, (_, i) => rec.call('POST', '/api/appointments', { doc: appt({ patient: i + 1 }) })));
  assert.equal(res.filter(r => r.status === 201).length, 1);
  assert.equal(res.filter(r => r.status === 409 && r.body.error === 'SLOT_TAKEN').length, 19);
  t.close();
});

test('«حضر»: يصل الحدث فوراً لشاشة الطابور وغرفة الطبيب المعني فقط', async () => {
  const t = await boot();
  const rec = t.device('rec', { role: 'reception' }), tv = t.device('tv', { role: 'reception' });
  const d1 = t.device('d1', { role: 'doctor', doctorId: 1 }), d2 = t.device('d2', { role: 'doctor', doctorId: 2 });
  await rec.call('POST', '/api/patients', { doc: { id: 1, name: 'سامر خالد', mobile: '0599', allergies: 'بنسلين' } });
  const a = (await rec.call('POST', '/api/appointments', { doc: appt() })).body.doc;
  const r = await rec.call('PATCH', '/api/appointments/' + a.id, { patch: { status: 'تم الحضور', arrivedAt: 'T' }, v: a._v });
  assert.equal(r.status, 200);
  assert.equal(tv.got('doc:upsert').filter(e => e.tbl === 'appointments').pop().doc.status, 'تم الحضور');
  assert.equal(d1.got('patient:routed').length, 1);        // طبيب الموعد يُبلَّغ
  assert.equal(d2.got('patient:routed').length, 0);        // الطبيب الآخر لا
  assert.equal(d2.got('doc:upsert').filter(e => e.tbl === 'appointments').length, 0);
  t.close();
});

test('OCC عبر HTTP: موظفان يعدّلان من الإصدار نفسه → الثاني 409 CONFLICT ومعه النسخة الحالية', async () => {
  const t = await boot(); const a1 = t.device('a', { role: 'reception' }), a2 = t.device('b', { role: 'reception' });
  const a = (await a1.call('POST', '/api/appointments', { doc: appt() })).body.doc;
  assert.equal((await a1.call('PATCH', '/api/appointments/' + a.id, { patch: { time: '10:00' }, v: 1 })).status, 200);
  const r = await a2.call('PATCH', '/api/appointments/' + a.id, { patch: { time: '11:00' }, v: 1 });
  assert.equal(r.status, 409); assert.equal(r.body.error, 'CONFLICT'); assert.equal(r.body.current.time, '10:00');
  t.close();
});

test('ضغطتا «حضر» معاً: كلتاهما 200، حدث توجيه واحد فقط', async () => {
  const t = await boot(); const a1 = t.device('a', { role: 'reception' }), a2 = t.device('b', { role: 'reception' }), d1 = t.device('d1', { role: 'doctor', doctorId: 1 });
  const a = (await a1.call('POST', '/api/appointments', { doc: appt() })).body.doc;
  const [x, y] = await Promise.all([a1, a2].map(c => c.call('PATCH', '/api/appointments/' + a.id, { patch: { status: 'تم الحضور' }, v: a._v })));
  assert.deepEqual([x.status, y.status], [200, 200]);
  assert.equal(d1.got('patient:routed').length, 1);
  t.close();
});

test('خصوصية الزيارة: السريري لا يصل للاستقبال ولا لطبيب آخر، ويصل للمدير وللطبيب صاحبها، والصيدلاني يأخذ التشخيص فقط', async () => {
  const t = await boot();
  const rec = t.device('rec', { role: 'reception' }), adm = t.device('adm', { role: 'admin' }), ph = t.device('ph', { role: 'pharmacist' });
  const d1 = t.device('d1', { role: 'doctor', doctorId: 1 }), d2 = t.device('d2', { role: 'doctor', doctorId: 2 });
  const v = { appt: 5, patient: 1, doctor: 1, status: 'جارٍ', started: 'T', complaint: 'صداع', diagnosis: 'شقيقة', notes: 'سري' };
  await d1.call('POST', '/api/visits', { doc: v });
  const only = (c) => c.got('doc:upsert').filter(e => e.tbl === 'visits')[0].doc;
  assert.equal(only(rec).complaint, undefined); assert.equal(only(rec).status, 'جارٍ');     // شاشة الطابور تعرف «الحالي» بلا بيانات سريرية
  assert.equal(only(adm).complaint, 'صداع'); assert.equal(only(d1).notes, 'سري');
  assert.equal(only(ph).diagnosis, 'شقيقة'); assert.equal(only(ph).complaint, undefined);
  assert.equal(d2.got('doc:upsert').filter(e => e.tbl === 'visits')[0].doc.diagnosis, undefined);
  t.close();
});

test('اللقطة الأولية: الطبيب يرى مواعيده ومرضاه فقط، والاستقبال لا يرى الحقول السريرية', async () => {
  const t = await boot(); const rec = t.device('rec', { role: 'reception' });
  await rec.call('POST', '/api/import', { tables: {
    patients: [{ id: 1, name: 'أ', mobile: '1', allergies: 'x' }, { id: 2, name: 'ب', mobile: '2' }],
    appointments: [appt({ id: 1, patient: 1, doctor: 1 }), appt({ id: 2, patient: 2, doctor: 2, time: '10:00' })],
    visits: [{ id: 1, appt: 1, patient: 1, doctor: 1, status: 'جارٍ', diagnosis: 'د' }],
    doctors: [{ id: 1, name: 'د1' }, { id: 2, name: 'د2' }] } });
  const d1 = t.device('d1', { role: 'doctor', doctorId: 1 });
  const s = (await d1.call('GET', '/api/snapshot')).body.tables;
  assert.deepEqual(s.appointments.map(x => x.id), [1]); assert.deepEqual(s.patients.map(x => x.id), [1]); assert.equal(s.visits[0].diagnosis, 'د');
  const sr = (await rec.call('GET', '/api/snapshot')).body.tables;
  assert.equal(sr.visits[0].diagnosis, undefined); assert.equal(sr.appointments.length, 2); assert.equal(sr.doctors.length, 2);
  t.close();
});

test('الملفات الثابتة: الواجهة تُخدم، ومجلد الخادم والخروج من الجذر ممنوعان', async () => {
  const t = await boot();
  assert.equal((await fetch(t.base + '/queue.html')).status, 200);
  assert.equal((await fetch(t.base + '/server/store.js')).status, 404);
  assert.equal((await fetch(t.base + '/%2e%2e/%2e%2e/etc/passwd')).status, 404);
  t.close();
});

test('GET /api/public/doctors: التخصصات + صورة ونبذة الطبيب من اللوحة، وتُرفض الصور غير data:image', async () => {
  const t = await boot(); const adm = t.device('adm', { role: 'admin' });
  const PNG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  await adm.call('POST', '/api/specialties', { doc: { id: 1, name: 'أسنان', nameEn: 'Dentistry' } });
  await adm.call('POST', '/api/doctors', { doc: { id: 1, name: 'د. سارة', specialty: 1, active: true, photo: PNG, bio: 'خبرة 10 سنوات\nزراعة أسنان', bioEn: '10 years' } });
  await adm.call('POST', '/api/doctors', { doc: { id: 2, name: 'د. خالد', specialty: 1, active: true, photo: 'https://evil.example/x.png', bio: '<b>x</b>' } });
  await adm.call('POST', '/api/doctors', { doc: { id: 3, name: 'د. مخفي', specialty: 1, active: false } });
  const r = await (await fetch(t.base + '/api/public/doctors')).json();
  assert.deepEqual(r.specialties, [{ id: 1, name: 'أسنان', nameEn: 'Dentistry' }]);
  assert.equal(r.doctors.length, 2);
  assert.equal(r.doctors[0].photo, PNG); assert.equal(r.doctors[0].bio, 'خبرة 10 سنوات\nزراعة أسنان'); assert.equal(r.doctors[0].bioEn, '10 years');
  assert.equal(r.doctors[1].photo, '');                       // رابط خارجي مرفوض
  t.close();
});

test('GET /api/public/doctors: خدمات «تظهر في الموقع» فقط + ساعات الدوام من settings', async () => {
  const t = await boot(); const adm = t.device('adm2', { role: 'admin' });
  await adm.call('POST', '/api/specialties', { doc: { id: 1, name: 'أسنان' } });
  await adm.call('POST', '/api/services', { doc: { id: 1, name: 'تنظيف أسنان', price: 100, showOnSite: true, specialty: 1, desc: 'وصف', icon: '🦷' } });
  await adm.call('POST', '/api/services', { doc: { id: 2, name: 'كشف', price: 50 } });
  await adm.call('POST', '/api/settings', { doc: { id: 1, open: 10, close: 18, hours: 'السبت–الخميس 10–6', phone: '059' } });
  const r = await (await fetch(t.base + '/api/public/doctors')).json();
  assert.equal(r.services.length, 1); assert.equal(r.services[0].specialty, 'أسنان'); assert.equal(r.services[0].price, 100);
  assert.equal(r.site.open, 10); assert.equal(r.site.close, 18); assert.equal(r.site.hours, 'السبت–الخميس 10–6');
  t.close();
});
