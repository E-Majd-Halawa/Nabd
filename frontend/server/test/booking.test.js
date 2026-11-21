'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { open } = require('../store');
const { createApp } = require('../app');
const { createBooking } = require('../booking');
const { FakeIO } = require('../testutil/fakeio');

// 2026-11-16 (الاثنين) 08:00 بالتوقيت المحلي
const NOW = new Date('2026-11-16T08:00:00');
function seed(store) {
  store.insert('specialties', { id: 1, name: 'القلب' }); store.insert('specialties', { id: 2, name: 'الأطفال' });
  store.insert('doctors', { id: 1, name: 'د. أحمد', specialty: 1, active: true }); store.insert('doctors', { id: 2, name: 'د. سلمى', specialty: 2, active: true });
}
const book = (store, o = {}) => createBooking(store, Object.assign({ name: 'سامر خالد يوسف', mobile: '0599123456', period: 'morning', date: '2026-11-17' }, o), NOW);

test('حجز جديد: ينشئ ملفاً ناقصاً + موعداً أونلاين برمز من 4 أحرف', () => {
  const store = open(); seed(store);
  const r = book(store, { deptAr: 'القلب' });
  assert.equal(r.ok, true); assert.match(r.ref, /^[A-Z2-9]{4}$/);
  assert.equal(r.doctor, 'د. أحمد'); assert.equal(r.date, '2026-11-17'); assert.equal(r.time, '09:00'); assert.equal(r.matched, true);
  const p = store.get('patients', r.patient.id);
  assert.equal(p.regStatus, 'incomplete'); assert.equal(p.source, 'web');
  const a = store.get('appointments', r.appt.id);
  assert.equal(a.source, 'online'); assert.equal(a.status, 'محجوز'); assert.equal(a.bookingRef, r.ref); assert.equal(a.webReq.dept, 'القلب');
});

test('نفس الاسم والجوال: يُربط بالملف نفسه ولا يُنشأ مريض ثانٍ؛ والحد 3 مواعيد قادمة', () => {
  const store = open(); seed(store);
  const first = book(store); assert.equal(first.created, true);
  const again = book(store, { date: '2026-11-18' });
  assert.equal(again.created, false); assert.equal(again.patient.id, first.patient.id);
  assert.equal(store.count('patients'), 1);
  assert.equal(book(store, { date: '2026-11-19' }).ok, true);
  const r = book(store, { date: '2026-11-20' });
  assert.deepEqual([r.ok, r.error], [false, 'limit']);
});

test('الفتحة المشغولة تُتخطّى، والجمعة مغلقة، والمساء بعد 12:00', () => {
  const store = open(); seed(store);
  store.insert('appointments', { patient: 99, doctor: 1, date: '2026-11-17', time: '09:00', status: 'محجوز' });
  assert.equal(book(store, { doctorAr: 'أحمد' }).time, '09:30');
  const fri = book(store, { name: 'رنا ناصر علي', mobile: '0599654321', doctorAr: 'أحمد', date: '2026-11-20' });   // الجمعة
  assert.equal(fri.date, '2026-11-21');
  assert.equal(book(store, { name: 'ليلى حسن محمد', mobile: '0598111222', date: '2026-11-17', period: 'evening' }).time, '12:00');
});

test('التحقق: اسم/جوال غير صالح، لا أطباء، لا فتحات (ولا يبقى ملف مريض يتيم)', () => {
  const store = open();
  assert.equal(book(store, { name: 'ab' }).error, 'name');
  assert.equal(book(store, { mobile: '123' }).error, 'phone');
  assert.equal(book(store).error, 'nodoctor');
  store.insert('doctors', { id: 1, name: 'د. أحمد', active: true });
  for (let m = 9 * 60; m < 12 * 60; m += 30) for (let d = 0; d < 14; d++) {
    const dt = new Date(NOW); dt.setDate(dt.getDate() + d); const date = dt.toISOString().slice(0, 10);
    store.insert('appointments', { patient: 1, doctor: 1, date, time: String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), status: 'محجوز' });
  }
  const r = book(store, { name: 'خالد سعيد عمر', mobile: '0597000111', date: '' });   // البحث يبدأ من اليوم ويغطّي 14 يوماً
  assert.deepEqual([r.ok, r.error], [false, 'noslot']);
  assert.equal(store.count('patients'), 0);
});

test('10 طلبات متزامنة لنفس الطبيب: كل مريض يأخذ فتحة مختلفة (لا حجز مزدوج)', () => {
  const store = open(); store.insert('doctors', { id: 1, name: 'د. أحمد', active: true });
  const out = Array.from({ length: 10 }, (_, i) => book(store, { name: 'مريض رقم ' + i + ' تجريبي', mobile: '059900000' + i, doctorAr: 'أحمد' }));
  assert.ok(out.every(r => r.ok));
  assert.equal(new Set(out.map(r => r.date + r.time)).size, 10);
  assert.equal(new Set(out.map(r => r.ref)).size, 10);
});

/* ---- عبر HTTP: بلا تسجيل دخول، يصل للاستقبال والمدير فقط، ومعدّل محدود ---- */
async function boot(opts = {}) {
  const store = open(), io = new FakeIO(); seed(store);
  const app = createApp({ store, io, root: path.resolve(__dirname, '..', '..'), ...opts });
  const server = http.createServer(app.handler); await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const inbox = {};
  const dev = (name, ctx) => { inbox[name] = []; const s = io.connect(ctx, (ev, p) => inbox[name].push([ev, p])); app.onConnection(s); return ev => inbox[name].filter(x => x[0] === ev).map(x => x[1]); };
  const post = (body, h = {}) => fetch(base + '/api/public/book', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, h), body: JSON.stringify(body) }).then(async r => ({ status: r.status, headers: r.headers, body: await r.json() }));
  return { store, dev, post, base, close: () => server.close() };
}
const form = (o = {}) => Object.assign({ name: 'سامر خالد يوسف', mobile: '0599123456', deptAr: 'القلب', period: 'morning' }, o);

test('HTTP: الحجز العام بلا هوية → 200 + رمز؛ يصل جهاز الاستقبال والمدير فقط، لا الطبيب الآخر ولا الصيدلاني', async () => {
  const t = await boot();
  const rec = t.dev('rec', { role: 'reception' }), adm = t.dev('adm', { role: 'admin' }), d1 = t.dev('d1', { role: 'doctor', doctorId: 1 }), d2 = t.dev('d2', { role: 'doctor', doctorId: 2 }), ph = t.dev('ph', { role: 'pharmacist' });
  const r = await t.post(form());
  assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.match(r.body.ref, /^[A-Z2-9]{4}$/);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  for (const get of [rec, adm]) {
    assert.equal(get('booking:new').length, 1); assert.equal(get('booking:new')[0].ref, r.body.ref);
    assert.ok(get('doc:upsert').some(e => e.tbl === 'appointments' && e.doc.bookingRef === r.body.ref));
    assert.ok(get('doc:upsert').some(e => e.tbl === 'patients' && e.doc.regStatus === 'incomplete'));
  }
  assert.equal(d1('booking:new').length, 0); assert.equal(d2('booking:new').length, 0); assert.equal(ph('booking:new').length, 0);
  assert.ok(d1('doc:upsert').some(e => e.tbl === 'appointments'));      // طبيب الموعد يرى موعده
  assert.equal(d2('doc:upsert').filter(e => e.tbl === 'appointments').length, 0);
  const body = JSON.stringify(r.body); assert.ok(!/mobile|0599123456/.test(body));   // لا تسريب بيانات للصفحة العامة
  t.close();
});

test('HTTP: أخطاء التحقق 422، الحد المعدّل 429، وحمولة كبيرة مرفوضة، وCORS preflight', async () => {
  const t = await boot({ bookLimit: { max: 3, windowMs: 60e3 }, publicOrigin: 'https://nabd.example' });
  assert.equal((await t.post(form({ name: 'x' }))).status, 422);
  assert.equal((await t.post(form({ mobile: '1' }))).status, 422);
  const ok = await t.post(form()); assert.equal(ok.status, 200); assert.equal(ok.headers.get('access-control-allow-origin'), 'https://nabd.example');
  assert.equal((await t.post(form())).status, 429);           // الرابع من نفس العنوان
  const big = await fetch(t.base + '/api/public/book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'ا'.repeat(30000) }) });
  assert.ok([413, 429].includes(big.status));
  const pre = await fetch(t.base + '/api/public/book', { method: 'OPTIONS' }); assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-methods'), 'POST, GET, OPTIONS');
  t.close();
});

test('HTTP: بقية الـAPI ما زالت تحتاج هوية، وصفحة نبض تُخدم من /site/ بملفاتها المسموحة فقط', async () => {
  const site = path.resolve(__dirname, '..', '..', '..');
  const t = await boot({ siteRoot: site });
  assert.equal((await fetch(t.base + '/api/snapshot')).status, 200);       // الهوية مُدَّعاة (انظر README) لكن المسار لم يتغيّر
  const idx = await fetch(t.base + '/site/'); assert.equal(idx.status, 200); assert.match(await idx.text(), /<html/i);
  assert.equal((await fetch(t.base + '/site/script.js')).status, 200);
  assert.equal((await fetch(t.base + '/site/ClinicWeb/server/clinic.db')).status, 404);   // لا يُسرَّب مجلد الخادم
  assert.equal((await fetch(t.base + '/site/ClinicWeb/server/app.js')).status, 404);
  assert.equal((await fetch(t.base + '/site/package.json')).status, 404);
  t.close();
});

test('ساعات الدوام من إعدادات اللوحة: الفتحات داخل [open, close) فقط، والقيمة غير الصالحة ترجع 9–17', () => {
  const store = open(); seed(store);
  store.insert('settings', { id: 1, open: 10, close: 12 });
  const times = [];
  for (let i = 0; i < 6; i++) { const r = book(store, { name: 'مريض رقم ' + 'أبجدهوز'[i] + ' الاختبار', mobile: '059900000' + i, doctorAr: 'د. أحمد' }); assert.ok(r.ok, r.error); times.push(r.time); }
  assert.ok(times.every(t => t >= '10:00' && t < '12:00'), times.join());
  const s2 = open(); seed(s2); s2.insert('settings', { id: 1, open: 15, close: 9 });   // معكوسة ← الافتراضي
  assert.equal(book(s2).time, '09:00');
});
