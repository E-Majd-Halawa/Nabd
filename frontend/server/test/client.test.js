'use strict';
/* اختبار تكاملي: عميلان (أو أكثر) حقيقيان لـ realtime.js + الخادم الحقيقي (REST) + Socket.io وهمي بنفس دلالات الغرف */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { open } = require('../store');
const { createApp } = require('../app');
const { FakeIO } = require('../testutil/fakeio');
const RTMOD = require('../../js/core/realtime.js');

const ROOT = path.resolve(__dirname, '..', '..');
const dbSrc = fs.readFileSync(path.join(ROOT, 'js/core/db.js'), 'utf8');
const DB_CODE = dbSrc.slice(dbSrc.indexOf('const DB = {'), dbSrc.indexOf('const SCHEMA'));   // نفس كائن DB الحقيقي

async function world() {
  const store = open(), io = new FakeIO();
  const app = createApp({ store, io, root: ROOT });
  const server = http.createServer(app.handler); await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const clients = [];
  const client = (name, me, seed) => {
    const mem = {}; const ls = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
    const DB = new Function('localStorage', DB_CODE + '; return DB;')(ls);
    Object.entries(seed || {}).forEach(([t, rows]) => DB.set(t, rows));
    const notes = [], changes = [], routed = [];
    const ctl = { paused: false };
    const ioFn = (url, opts) => {
      const h = {}; const s = { on: (ev, fn) => { h[ev] = fn; } };
      const srv = io.connect(opts.auth, (ev, p) => { if (!ctl.paused && h[ev]) h[ev](p); }); app.onConnection(srv);
      setTimeout(() => h.connect && h.connect(), 0); return s;
    };
    const RT = RTMOD.create({ DB, clientId: name, fetchFn: fetch, baseUrl: base, ioFn, identity: () => me,
      notify: (m) => notes.push(m), emitChange: t => changes.push(t), setTimer: fn => setTimeout(fn, 0) });
    RT.on('routed', e => routed.push(e));
    const c = { DB, RT, notes, changes, routed, ctl, ls };
    clients.push(c); return c;
  };
  const settle = async (ms = 60) => { await new Promise(r => setTimeout(r, ms)); await Promise.all(clients.flatMap(c => [])); };
  const ready = async c => { c.RT.start(); for (let i = 0; i < 50 && !c.RT.connected; i++) await new Promise(r => setTimeout(r, 10)); assert.ok(c.RT.connected, 'اتصل'); };
  return { store, client, settle, ready, base, close: () => server.close() };
}
const appt = (o = {}) => Object.assign({ patient: 1, doctor: 1, date: '2026-11-10', time: '09:00', status: 'محجوز' }, o);
const SEED = { patients: [{ id: 1, name: 'سامر خالد', mobile: '0599' }], doctors: [{ id: 1, name: 'د. أحمد' }], appointments: [Object.assign(appt(), { id: 1 })] };

test('أول عميل (استقبال) يرفع بياناته للخادم، والثاني يستلمها', async () => {
  const w = await world();
  const a = w.client('A', { role: 'reception' }, SEED), b = w.client('B', { role: 'reception' });
  await w.ready(a); await w.ready(b);
  assert.equal(w.store.count('appointments'), 1);
  assert.equal(b.DB.get('appointments').length, 1); assert.equal(b.DB.get('patients')[0].name, 'سامر خالد');
  w.close();
});

test('«حضر» على جهاز الاستقبال يظهر فوراً على جهاز الطابور ويُبلَّغ الطبيب', async () => {
  const w = await world();
  const rec = w.client('rec', { role: 'reception' }, SEED), tv = w.client('tv', { role: 'reception' }), doc = w.client('doc', { role: 'doctor', id: 3, doctorId: 1 });
  await w.ready(rec); await w.ready(tv); await w.ready(doc);
  rec.DB.update('appointments', 1, { status: 'تم الحضور', arrivedAt: 'T' });
  await w.settle();
  assert.equal(tv.DB.find('appointments', 1).status, 'تم الحضور');
  assert.ok(tv.changes.includes('appointments'));                       // حدث storage يُطلق ← الصفحة تعيد الرسم
  assert.equal(doc.DB.find('appointments', 1).status, 'تم الحضور');
  assert.equal(doc.routed.length, 1);
  assert.equal(doc.DB.find('patients', 1).name, 'سامر خالد');            // اسم المريض وصل لجهاز طبيبه
  w.close();
});

test('لا ازدواج إرسال: DB.insert واحد = سجل واحد على الخادم', async () => {
  const w = await world();
  const rec = w.client('rec', { role: 'reception' }, SEED); await w.ready(rec);
  rec.DB.insert('appointments', appt({ id: 2, time: '10:00' })); await w.settle();
  assert.equal(w.store.count('appointments'), 2);
  assert.equal(rec.DB.get('appointments').length, 2);
  assert.equal(rec.DB.find('appointments', 2)._v, 1);
  w.close();
});

test('OCC: موظف يعدّل من نسخة قديمة → يُرفض ويعود لحالة الخادم مع رسالة', async () => {
  const w = await world();
  const a = w.client('A', { role: 'reception' }, SEED), b = w.client('B', { role: 'reception' });
  await w.ready(a); await w.ready(b);
  b.ctl.paused = true;                                                    // B لا يستقبل الأحداث (شبكة بطيئة)
  a.DB.update('appointments', 1, { time: '10:30' }); await w.settle();
  b.DB.update('appointments', 1, { status: 'ملغي' }); await w.settle();   // يعدّل وهو يرى الإصدار 1
  assert.equal(b.DB.find('appointments', 1).time, '10:30');               // رجع لنسخة الخادم
  assert.equal(b.DB.find('appointments', 1).status, 'محجوز');             // التعديل المرفوض لم يبقَ
  assert.ok(b.notes.some(m => m.includes('عدّل مستخدم آخر')));
  w.close();
});

test('الحجز المتزامن لنفس الفتحة من جهازين: واحد ينجح والآخر SLOT_TAKEN ولا يُحفظ عنده شيء', async () => {
  const w = await world();
  const a = w.client('A', { role: 'reception' }, { patients: SEED.patients, doctors: SEED.doctors }), b = w.client('B', { role: 'reception' });
  await w.ready(a); await w.ready(b);
  const [x, y] = await Promise.all([a.RT.book(appt({ patient: 1 })), b.RT.book(appt({ patient: 1 }))]);
  assert.equal([x, y].filter(r => r.ok).length, 1);
  const lose = [x, y].find(r => !r.ok); assert.equal(lose.code, 'SLOT_TAKEN'); assert.match(lose.message, /حُجزت للتو/);
  assert.equal(w.store.count('appointments'), 1);
  await w.settle();
  assert.equal(a.DB.get('appointments').length, 1); assert.equal(b.DB.get('appointments').length, 1);   // كلاهما يرى الحجز نفسه
  w.close();
});

test('الإدراج التفاؤلي (قائمة الانتظار/الأونلاين) على فتحة مأخوذة يُتراجع عنه تلقائياً', async () => {
  const w = await world();
  const a = w.client('A', { role: 'reception' }, SEED), b = w.client('B', { role: 'reception' });
  await w.ready(a); await w.ready(b);
  b.ctl.paused = true;
  b.DB.insert('appointments', appt({ id: 9, patient: 1 })); await w.settle();
  assert.equal(b.DB.find('appointments', 9), undefined);
  assert.ok(b.notes.some(m => m.includes('حُجزت للتو')));
  assert.equal(w.store.count('appointments'), 1);
  w.close();
});

test('الخصوصية على العميل: جهاز الاستقبال لا يحمل التشخيص، وجهاز الطبيب صاحب الزيارة يحمله', async () => {
  const w = await world();
  const rec = w.client('rec', { role: 'reception' }, SEED), doc = w.client('doc', { role: 'doctor', id: 3, doctorId: 1 });
  await w.ready(rec); await w.ready(doc);
  doc.DB.insert('visits', { id: 1, appt: 1, patient: 1, doctor: 1, status: 'جارٍ', started: 'T', diagnosis: 'شقيقة' }); await w.settle();
  assert.equal(rec.DB.find('visits', 1).status, 'جارٍ');
  assert.equal(rec.DB.find('visits', 1).diagnosis, undefined);
  assert.equal(doc.DB.find('visits', 1).diagnosis, 'شقيقة');
  w.close();
});

test('الحذف ينتقل للجميع، وانقطاع الاتصال ثم العودة يعيد المزامنة من اللقطة', async () => {
  const w = await world();
  const a = w.client('A', { role: 'reception' }, SEED), b = w.client('B', { role: 'reception' });
  await w.ready(a); await w.ready(b);
  a.DB.remove('appointments', 1); await w.settle();
  assert.equal(b.DB.get('appointments').length, 0);
  b.ctl.paused = true;                                                    // انقطاع: B يفوّته حدث
  a.DB.insert('appointments', appt({ id: 5, time: '12:00' })); await w.settle();
  assert.equal(b.DB.get('appointments').length, 0);
  b.ctl.paused = false; await b.RT._hello();                              // عودة الاتصال
  assert.equal(b.DB.get('appointments').length, 1);
  w.close();
});
