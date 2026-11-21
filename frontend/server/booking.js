'use strict';
/* ==========================================================
   booking.js — الحجز العام من صفحة نبض (بدون تسجيل دخول) على الخادم
   نفس قواعد ClinicWeb/bridge.html لكن تعمل مرة واحدة على الخادم فيراها كل أجهزة الاستقبال:
   - التحقق من الاسم والجوال (الصفحة العامة لا يُوثق بها).
   - مريض مسجّل بنفس الاسم والجوال → يُربط الحجز بملفه، وإلا يُنشأ ملف ناقص (regStatus='incomplete', source='web').
   - لا يزيد عدد مواعيد المريض القادمة عن MAX_ACTIVE (حماية من الإرسال المتكرر).
   - اختيار الطبيب: الطبيب المطلوب بالاسم ← أطباء القسم المطلوب ← كل الأطباء الفعّالين، ثم أول فتحة حرة (الجمعة مغلقة).
   - الفتحة تُقفل بالفهرس الفريد uq_slot في store.js: عند التزاحم تُجرَّب الفتحة التالية تلقائياً.
   - دالة متزامنة بالكامل (node:sqlite متزامنة) فلا يتداخل طلبان في توليد رمز الحجز.
   ساعات الدوام تأتي من إعدادات اللوحة (settings.open/close) كما في book.html / bridge.html.
   ========================================================== */
const { StoreError } = require('./store');

const WORK_DEF = { open: 9, close: 17 }, STEP = 30, DAYS_AHEAD = 30, SEARCH_DAYS = 14, MAX_ACTIVE = 3, LEAD_MIN = 30;
const INACTIVE = new Set(['ملغي', 'لم يحضر']);
const REF_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const pad = n => String(n).padStart(2, '0');
const hm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/* ---- تطبيع النص العربي والهاتف (نسخة من js/core/helpers.js و feedback.js) ---- */
const norm = s => String(s == null ? '' : s).toLowerCase()
  .replace(/[\u064b-\u0670\u06df\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
const nameParts = s => String(s || '').trim().split(/\s+/).filter(Boolean);
function normPhone(s) {
  const d = String(s == null ? '' : s).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 1776).replace(/\D/g, '');
  return d.length >= 7 ? d.slice(-9) : '';
}
function editDist1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}
const tokEq = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && editDist1(a, b));
const nameTokens = s => nameParts(norm(s));
function nameMatch(a, b) {
  const A = nameTokens(a), B = nameTokens(b);
  if (!A.length || !B.length) return '';
  if (A.join(' ') === B.join(' ')) return 'same';
  const [S, L] = A.length <= B.length ? [A, B] : [B, A];
  if (!tokEq(S[0], L[0])) return '';
  const pool = L.slice();
  for (const t of S) { const k = pool.findIndex(x => tokEq(t, x)); if (k < 0) return ''; pool.splice(k, 1); }
  return S.length >= 2 ? 'similar' : '';
}
const loose = (a, b) => {
  const strip = s => norm(String(s || '').replace(/^د[.\s]+/, ''));
  a = strip(a); b = strip(b);
  return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
};

/* الفتحات المرشّحة بالترتيب: من التاريخ المطلوب (أو اليوم) خلال SEARCH_DAYS يوماً، الفترة المفضلة فقط */
/* ساعات الدوام من جدول settings (تضبطها اللوحة)؛ قيمة غير صالحة ← الافتراضي 9–17 */
function workHours(store) {
  const s = store.get('settings', 1) || {}, o = Number(s.open), c = Number(s.close);
  return Number.isInteger(o) && Number.isInteger(c) && o >= 0 && c <= 24 && o < c ? { open: o, close: c } : WORK_DEF;
}

function* candidates(docs, appts, fromDate, period, now, wh = WORK_DEF) {
  const OPEN = wh.open * 60, CLOSE = wh.close * 60;
  const start = new Date((fromDate || ymd(now)) + 'T12:00:00'), nowMin = now.getHours() * 60 + now.getMinutes();
  const inPeriod = m => (period === 'evening' ? m >= 12 * 60 : m < 12 * 60);
  for (let i = 0; i < SEARCH_DAYS; i++) {
    const d = new Date(start); d.setDate(d.getDate() + i);
    if (d.getDay() === 5) continue;                                    // الجمعة مغلقة
    const date = ymd(d), isToday = date === ymd(now);
    for (const doc of docs) {
      const busy = new Set(appts.filter(a => Number(a.doctor) === Number(doc.id) && a.date === date && !INACTIVE.has(a.status)).map(a => a.time));
      for (let m = OPEN; m < CLOSE; m += STEP) {
        if (!inPeriod(m) || busy.has(hm(m)) || (isToday && m <= nowMin + LEAD_MIN)) continue;
        yield { doctor: doc, date, time: hm(m) };
      }
    }
  }
}

function newRef(appts) {
  const used = new Set(appts.map(a => a.bookingRef).filter(Boolean));
  let ref;
  do { ref = Array.from({ length: 4 }, () => REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]).join(''); } while (used.has(ref));
  return ref;
}

/* data: {name, mobile, deptAr?, doctorAr?, date?, period?, note?}
   النتيجة: {ok:true, ref, doctor, date, time, matched, patient, appt, created} أو {ok:false, error} (name|phone|limit|nodoctor|noslot) */
function createBooking(store, data, now = new Date()) {
  data = data || {};
  const name = clean(data.name, 80), mobile = clean(data.mobile, 20);
  if (name.length < 3) return { ok: false, error: 'name' };
  if (normPhone(mobile).length < 9) return { ok: false, error: 'phone' };
  const today = ymd(now), mx = new Date(now); mx.setDate(mx.getDate() + DAYS_AHEAD);
  let date = /^\d{4}-\d{2}-\d{2}$/.test(data.date || '') ? data.date : '';
  if (date && (date < today || date > ymd(mx))) date = '';
  const period = data.period === 'evening' ? 'evening' : 'morning';

  const patients = store.list('patients'), appts = store.list('appointments');
  const ph = normPhone(mobile);
  const dup = patients.find(p => [normPhone(p.mobile), normPhone(p.tel)].some(x => x && x === ph) && nameMatch(name, p.name));
  if (dup && appts.filter(a => Number(a.patient) === Number(dup.id) && a.status === 'محجوز' && a.date >= today).length >= MAX_ACTIVE)
    return { ok: false, error: 'limit' };

  const active = store.list('doctors').filter(d => d.active !== false);
  if (!active.length) return { ok: false, error: 'nodoctor' };
  const deptAr = clean(data.deptAr, 60), docAr = clean(data.doctorAr, 60);
  const wantedDoc = docAr && active.find(d => loose(d.name, docAr));
  const spec = deptAr && store.list('specialties').find(s => loose(s.name, deptAr));
  let pool, matched;
  if (wantedDoc) { pool = [wantedDoc]; matched = true; }
  else if (spec) { pool = active.filter(d => String(d.specialty) === String(spec.id)); matched = pool.length > 0; if (!matched) pool = active; }
  else { pool = active; matched = false; }

  // ملف المريض: يُنشأ قبل الموعد ويُحذف إن لم تُحجز أي فتحة
  let patient = dup || null, created = false;
  const ensurePatient = () => {
    if (patient) return;
    patient = store.insert('patients', {
      name: nameParts(name).join(' '), birth: '', gender: '', nat: null, tel: '', mobile, address: '', friend: '', friendTel: '',
      date: now.toLocaleString('ar-EG'), note: '', allergies: '', chronic: '', img: '', regStatus: 'incomplete', source: 'web',
    });
    created = true;
  };
  const tryBook = docs => {
    for (const slot of candidates(docs, appts, date, period, now, workHours(store))) {
      ensurePatient();
      try {
        const appt = store.insert('appointments', {
          patient: patient.id, doctor: Number(slot.doctor.id), date: slot.date, time: slot.time, status: 'محجوز', source: 'online', bookingRef: newRef(appts),
          webReq: { dept: deptAr, doctor: docAr, period, date, note: clean(data.note, 300), matched, docMatched: !!wantedDoc, at: now.toISOString() },
        });
        return { slot, appt };
      } catch (e) {
        if (e instanceof StoreError && e.code === 'SLOT_TAKEN') { appts.push({ doctor: slot.doctor.id, date: slot.date, time: slot.time, status: 'محجوز' }); continue; }   // حُجزت للتو: التالية
        throw e;
      }
    }
    return null;
  };
  let hit = tryBook(pool);
  if (!hit && pool !== active) { matched = false; hit = tryBook(active); }
  if (!hit) {
    if (created) store.remove('patients', patient.id, patient._v);
    return { ok: false, error: 'noslot' };
  }
  return { ok: true, ref: hit.appt.bookingRef, doctor: hit.slot.doctor.name, date: hit.slot.date, time: hit.slot.time, matched, patient, appt: hit.appt, created };
}

module.exports = { createBooking, normPhone, nameMatch };
