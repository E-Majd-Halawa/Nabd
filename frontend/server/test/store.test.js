'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../store');

const appt = (o = {}) => Object.assign({ patient: 1, doctor: 1, date: '2026-11-10', time: '09:00', status: 'محجوز' }, o);

test('الحجز الأول ينجح والثاني على نفس الفتحة يُرفض SLOT_TAKEN', () => {
  const s = open();
  const a = s.insert('appointments', appt());
  assert.equal(a._v, 1);
  assert.throws(() => s.insert('appointments', appt({ patient: 2 })), e => e.code === 'SLOT_TAKEN' && e.holder === a.id);
  assert.equal(s.count('appointments'), 1);
});

test('فتحة نفس الوقت عند طبيب آخر أو في يوم آخر مسموحة', () => {
  const s = open();
  s.insert('appointments', appt());
  s.insert('appointments', appt({ doctor: 2 }));
  s.insert('appointments', appt({ date: '2026-11-11' }));
  assert.equal(s.count('appointments'), 3);
});

test('الإلغاء يحرّر الفتحة، وإعادة التفعيل على فتحة مشغولة تُرفض', () => {
  const s = open();
  const a = s.insert('appointments', appt());
  const c = s.update('appointments', a.id, { status: 'ملغي' }, a._v).doc;
  const b = s.insert('appointments', appt({ patient: 2 }));              // الفتحة حرّة الآن
  assert.throws(() => s.update('appointments', a.id, { status: 'محجوز' }, c._v), e => e.code === 'SLOT_TAKEN' && e.holder === b.id);
  assert.equal(s.get('appointments', a.id).status, 'ملغي');              // لم يتغير شيء (rollback)
});

test('OCC: تعديل بإصدار قديم يُرفض CONFLICT ويعيد النسخة الحالية', () => {
  const s = open();
  const a = s.insert('appointments', appt());
  const r1 = s.update('appointments', a.id, { time: '10:00' }, 1);       // موظف 1
  assert.equal(r1.doc._v, 2);
  assert.throws(() => s.update('appointments', a.id, { status: 'ملغي' }, 1),   // موظف 2 ما زال على الإصدار 1
    e => e.code === 'CONFLICT' && e.current._v === 2 && e.current.time === '10:00');
});

test('ضغطتان متزامنتان على «حضر»: الثانية no-op وليست خطأ', () => {
  const s = open();
  const a = s.insert('appointments', appt());
  s.update('appointments', a.id, { status: 'تم الحضور' }, 1);
  const r = s.update('appointments', a.id, { status: 'تم الحضور' }, 1);
  assert.equal(r.noop, true);
  assert.equal(s.get('appointments', a.id)._v, 2);                       // لم يُرفع الإصدار مرة ثانية
});

test('سباق حقيقي: 50 طلب حجز لنفس الفتحة ينجح واحد فقط', () => {
  const s = open();
  let ok = 0, taken = 0;
  for (let i = 0; i < 50; i++) {
    try { s.insert('appointments', appt({ patient: i + 1 })); ok++; } catch (e) { if (e.code === 'SLOT_TAKEN') taken++; else throw e; }
  }
  assert.deepEqual([ok, taken], [1, 49]);
});

test('عمليتان (اتصالان) على نفس ملف قاعدة البيانات: تنجح واحدة فقط', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cw-')), 't.db');
  const s1 = open(f), s2 = open(f);
  const res = [s1, s2, s1, s2].map(s => { try { return s.insert('appointments', appt()).id; } catch (e) { return e.code; } });
  assert.equal(res.filter(x => typeof x === 'number').length, 1);
  assert.equal(res.filter(x => x === 'SLOT_TAKEN').length, 3);
  s1.close(); s2.close();
});

test('الأرقام: الخادم يعطي id تسلسلياً ولا يعيد استخدام رقم محذوف', () => {
  const s = open();
  const a = s.insert('appointments', appt({ time: '09:00' })), b = s.insert('appointments', appt({ time: '09:30' }));
  assert.deepEqual([a.id, b.id], [1, 2]);
  s.remove('appointments', b.id, b._v);
  assert.equal(s.insert('appointments', appt({ time: '10:00' })).id, 3);
});

test('id مكرر من عميل يُرفض ID_TAKEN مع رقم مقترح', () => {
  const s = open();
  s.insert('appointments', appt({ id: 5 }));
  assert.throws(() => s.insert('appointments', appt({ id: 5, time: '11:00' })), e => e.code === 'ID_TAKEN' && e.suggestedId === 6);
});

test('زيارة واحدة لكل موعد (VISIT_EXISTS) تمنع ازدواج «بدء الكشف»', () => {
  const s = open();
  const v1 = s.insert('visits', { appt: 7, patient: 1, doctor: 1, status: 'جارٍ' });
  assert.throws(() => s.insert('visits', { appt: 7, patient: 1, doctor: 1, status: 'جارٍ' }), e => e.code === 'VISIT_EXISTS' && e.current.id === v1.id);
});

test('الحذف بإصدار قديم يُرفض، وحذف سجل محذوف أصلاً آمن', () => {
  const s = open();
  const a = s.insert('appointments', appt());
  s.update('appointments', a.id, { note: 'x' }, 1);
  assert.throws(() => s.remove('appointments', a.id, 1), e => e.code === 'CONFLICT');
  assert.ok(s.remove('appointments', a.id, 2).removed);
  assert.equal(s.remove('appointments', a.id, 2).gone, true);
});

test('الاستيراد الأول يعمل مرة واحدة فقط ويحفظ الأرقام', () => {
  const s = open();
  assert.equal(s.importIfEmpty('appointments', [appt({ id: 4 }), appt({ id: 9, time: '10:00' })]).imported, 2);
  assert.equal(s.importIfEmpty('appointments', [appt({ id: 20, time: '12:00' })]).imported, 0);
  assert.equal(s.insert('appointments', appt({ time: '13:00' })).id, 10);
});

test('جدول غير مسموح', () => {
  assert.throws(() => open().list('users'), e => e.code === 'BAD_TABLE');
});
