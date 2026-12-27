"use strict";
/* app/helpers.js – أدوات مساعدة + الأيقونات + الثيم (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- أدوات مساعدة ---------- */
function esc(s) {
  return String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
// Aliases used by newer templates so every renderer escapes with the same rules.
// escapeHtml is the canonical name for new code: EVERY user-entered or
// server-supplied string interpolated into innerHTML (text or attribute)
// must go through it. esc/escH are the same function under legacy names.
const escapeHtml = esc;
const escH = esc;
// URL allow-list for href values built from stored/settings data: only
// http(s) survives, so javascript:/data: links can never be rendered.
// Returns "" for anything else. Still escapeHtml() the result in markup.
function safeHttpUrl(u) {
  try {
    const url = new URL(String(u || "").trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch (e) {
    return "";
  }
}
// Image src allow-list: inline data:image (uploaded photos/logos are
// stored that way) or http(s). Anything else renders no image.
function safeImgSrc(u) {
  const s = String(u || "").trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(s)) return s;
  return safeHttpUrl(s);
}
function $(id) {
  return document.getElementById(id);
}
function today() {
  const d = new Date();
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}
function nowText() {
  return new Date().toLocaleString("ar-EG");
}
function nameOf(table, id, key) {
  const r = DB.find(table, id);
  return r ? r[key || "name"] : "";
}
/* ---------- الاسم الكامل للمريض ----------
   الاسم الكامل = ثلاثة أجزاء على الأقل (الاسم + اسم الأب + العائلة). */
const nameParts = (s) => String(s || "").trim().split(/\s+/).filter(Boolean);
const isFullName = (s) => nameParts(s).length >= 3;
// الاسم كاملاً كما هو مسجّل (بمسافات منظّفة) — يُستعمل في الفواتير والسندات والتقارير
const patName = (id) => nameParts(nameOf("patients", id)).join(" ");
// الاسم + رقم الملف: يميّز المرضى المتشابهي الأسماء على الفاتورة المطبوعة
const patNameNo = (id) => patName(id) + (id ? " (ملف #" + id + ")" : "");

/* ---------- كشف تكرار المريض ----------
   الهاتف: أرقام فقط (يقبل الهندية ٠-٩)، وتُهمل البادئة الدولية/الصفر فيُقارَن آخر 9 أرقام
   (0599111222 = +970599111222 = 00972599111222). أقل من 7 أرقام لا يُعتدّ به.
   الاسم: تطبيع عربي (norm) + مطابقة تقريبية لكل جزء (خطأ حرف واحد في الأجزاء الطويلة). */
function normPhone(s) {
  const d = String(s == null ? "" : s)
    .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
    .replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 1776)
    .replace(/\D/g, "");
  return d.length >= 7 ? d.slice(-9) : "";
}
function _editDist1(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}
const _tokEq = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && _editDist1(a, b));
const _nameTokens = (s) => nameParts(norm(s));
// يعيد "same" (نفس الاسم بعد التطبيع) أو "similar" (جزء من الآخر/خطأ إملائي) أو ""
function nameMatch(a, b) {
  const A = _nameTokens(a), B = _nameTokens(b);
  if (!A.length || !B.length) return "";
  if (A.join(" ") === B.join(" ")) return "same";
  const [S, L] = A.length <= B.length ? [A, B] : [B, A];
  if (!_tokEq(S[0], L[0])) return ""; // الاسم الأول يجب أن يتقارب
  const pool = L.slice();
  for (const t of S) {
    const k = pool.findIndex((x) => _tokEq(t, x));
    if (k < 0) return "";
    pool.splice(k, 1);
  }
  return S.length >= 2 ? "similar" : "";
}
// يبحث في كل المرضى (لا في نطاق الطبيب). rec: {name, mobile, tel}. excludeId: عند التعديل.
// الدرجة: hard = نفس الاسم + نفس الجوال | phone = جوال/هاتف مطابق | name = اسم مطابق/قريب
function findDupPatients(rec, excludeId) {
  const ph = [normPhone(rec.mobile), normPhone(rec.tel)].filter(Boolean);
  const out = [];
  DB.get("patients").forEach((p) => {
    if (excludeId != null && String(p.id) === String(excludeId)) return;
    const samePhone = ph.length > 0 && [normPhone(p.mobile), normPhone(p.tel)].some((x) => x && ph.includes(x));
    const nm = nameMatch(rec.name, p.name);
    if (!samePhone && !nm) return;
    const level = samePhone && nm ? "hard" : samePhone ? "phone" : "name";
    out.push({ p, level, nm, samePhone });
  });
  const rank = { hard: 0, phone: 1, name: 2 };
  return out.sort((x, y) => rank[x.level] - rank[y.level]);
}
/* ---------- التسجيل الناقص (الحجز من موقع العيادة) ----------
   المريض واحد في جدول patients، وتفرّقه حالتان: regStatus = "incomplete" (حجز أونلاين لم يكتمل تسجيله) | "complete" (أو غير موجود = قديم/مكتمل)
   source: "web" (أنشأه الموقع) | "reception" (سجّله الاستقبال). والموعد: source = "online" | "reception" + bookingRef (رمز الحجز).
   لا يُسجَّل حضور المريض ولا يبدأ كشفه قبل اكتمال التسجيل (refuseCheckIn). يكتمل عند حفظ نموذج المريض في patients.html. */
const regIncomplete = (p) => !!p && p.regStatus === "incomplete";
const apptOnline = (a) => !!a && a.source === "online";
/* فاتورة الكشف المسبقة (pre) لموعد: الربط الأدق برقم الموعد (invoice.appt)، وإلا نفس المريض والطبيب في يوم الموعد،
   وإلا أقرب فاتورة مسبقة غير مربوطة خلال 7 أيام (مريض حضر في يوم غير موعده). apptId/day/doctor اختيارية. */
function findPreInvoice(patientId, doctorId, day, apptId) {
  const cand = DB.get("invoices").filter((i) => i.pre && !i.visit && i.situation !== "ملغية" && String(i.patient) === String(patientId));
  const byAppt = apptId != null && cand.find((i) => i.appt != null && String(i.appt) === String(apptId));
  if (byAppt) return byAppt;
  const free = cand.filter((i) => i.appt == null && (!i.doctor || !doctorId || String(i.doctor) === String(doctorId)));   // المربوطة بموعد آخر لا تُؤخذ
  const same = free.find((i) => i.dateKey === day);
  if (same) return same;
  const t = Date.parse((day || today()) + "T12:00:00");
  return free.filter((i) => Math.abs((Date.parse(i.dateKey + "T12:00:00") || 0) - t) <= 7 * 864e5)
    .sort((x, y) => Math.abs(Date.parse(x.dateKey + "T12:00:00") - t) - Math.abs(Date.parse(y.dateKey + "T12:00:00") - t))[0] || null;
}
// فاتورة رسوم كشف الموعد: فاتورة زيارته إن وُجدت، وإلا الفاتورة المسبقة
function apptFeeInvoice(a) {
  if (!a) return null;
  const v = DB.get("visits").find((x) => String(x.appt) === String(a.id));
  return (v && DB.get("invoices").find((i) => String(i.visit) === String(v.id) && i.situation !== "ملغية")) || findPreInvoice(a.patient, a.doctor, a.date, a.id);
}
const feeRemaining = (i) => Math.max(0, Number(i.sum || 0) - Number(i.discount || 0) - Number(i.returned || 0) - Number(i.paid || 0));
const feePaid = (a) => { const i = apptFeeInvoice(a); return !!i && feeRemaining(i) <= 0; };
function checkInBlock(a) {
  const p = a && DB.find("patients", a.patient);
  if (regIncomplete(p)) return "أكمل تسجيل المريض أولاً (حجز أونلاين) قبل تسجيل الحضور: " + p.name;
  // Billing is not migrated yet; in server mode the fee gate would always fail
  // because `invoices` is a local table. The API owns the authoritative rule
  // (patient completeness only), so keep the legacy fee check for local mode.
  const serverMode = typeof NabdAPI !== "undefined" && NabdAPI.isServer();
  if (!serverMode && apptOnline(a) && p && !feePaid(a)) return "حصّل رسوم الكشف أولاً قبل تسجيل الحضور: " + p.name;
  return "";
}
// true = ممنوع (ظهرت رسالة). يُستدعى قبل أي تسجيل حضور أو بدء كشف.
function refuseCheckIn(a) {
  const m = checkInBlock(a);
  if (!m) return false;
  const p = DB.find("patients", a.patient), inc = regIncomplete(p);
  const opts = inc && can("patients.write") ? { action: "إكمال التسجيل", ms: 9000, onAction: () => { location.href = "patients.html?complete=" + encodeURIComponent(a.patient); } }
    : !inc && can("invoices.write") ? { action: "تحصيل الكشف", ms: 9000, onAction: () => { location.href = feeUrl(a); } } : { ms: 7000 };
  toast(m, "err", opts);
  return true;
}
// رابط تحصيل الكشف: فاتورة جديدة مربوطة بالموعد، أو صفحة الفواتير إن وُجدت فاتورة غير مسدّدة
const feeUrl = (a) => { const i = apptFeeInvoice(a); return i ? "invoice.html" : "invoice.html?newFor=" + encodeURIComponent(a.patient) + "&doc=" + encodeURIComponent(a.doctor) + "&appt=" + encodeURIComponent(a.id); };
const onlineTag = (a) => apptOnline(a) ? `<span class="badge blue online-tag" title="حجز من موقع العيادة${a.bookingRef ? " — رمز الحجز " + esc(a.bookingRef) : ""}">أونلاين${a.bookingRef ? " · " + esc(a.bookingRef) : ""}</span>` : "";
/* واجهة الاستدعاء من موقع الحجز (لاحقاً يستدعيها الـ API). rec: {name, mobile, birth?, gender?, doctor, date, time}
   - مريض مسجّل بنفس الاسم والجوال → يُربط الحجز بملفه (لا ملف جديد). غير ذلك → ملف ناقص regStatus=incomplete.
   - يرجع {patient, appt, created} حيث appt.bookingRef هو الرمز الذي يظهر للمريض. */
function createOnlineBooking(rec) {
  const hard = findDupPatients({ name: rec.name, mobile: rec.mobile }).find((d) => d.level === "hard");
  let pid, created = false;
  if (hard) pid = hard.p.id;
  else {
    pid = DB.nextId("patients");
    DB.insert("patients", { id: pid, name: nameParts(rec.name).join(" "), birth: rec.birth || "", gender: rec.gender || "", nat: null, tel: "", mobile: String(rec.mobile || "").trim(),
      address: "", friend: "", friendTel: "", date: nowText(), note: "", allergies: "", chronic: "", img: "", regStatus: "incomplete", source: "web" });
    created = true;
  }
  const used = new Set(DB.get("appointments").map((a) => a.bookingRef).filter(Boolean)), CH = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let ref;
  do { ref = Array.from({ length: 4 }, () => CH[Math.floor(Math.random() * CH.length)]).join(""); } while (used.has(ref));
  const appt = DB.insert("appointments", { id: DB.nextId("appointments"), patient: pid, doctor: Number(rec.doctor), date: rec.date, time: rec.time, status: "محجوز", source: "online", bookingRef: ref });
  return { patient: DB.find("patients", pid), appt, created };
}
/* ---------- حالة الموعد «لم يحضر» ----------
   الموعد «المحجوز» الذي مضى يومه ولم تبدأ له زيارة يتحوّل تلقائياً إلى «لم يحضر» (آخر اليوم = أول تحميل في اليوم التالي).
   يُستدعى من buildLayout عند فتح أي صفحة وكل 10 دقائق، ويعيد عدد ما تحوّل. المواعيد القديمة غير المحسومة تتحوّل مرة واحدة عند أول تشغيل. */
const APPT_NOSHOW = "لم يحضر";
// الموعد غير الفعّال: لا يشغل وقت الطبيب ولا يدخل الطابور
const apptInactive = (s) => s === "ملغي" || s === APPT_NOSHOW;
function sweepNoShows() {
  // PostgreSQL (NoShowService cron) owns this transition in server mode; a local
  // sweep would only fake a status the API would revert on the next refresh.
  if (typeof NabdAPI !== "undefined" && NabdAPI.isServer()) return 0;
  const td = today(),
    started = new Set(DB.get("visits").map((v) => String(v.appt))),
    iso = new Date().toISOString(),
    hit = [];
  const next = DB.get("appointments").map((a) => {
    if (a.status !== "محجوز" || !a.date || a.date >= td || started.has(String(a.id))) return a;
    hit.push(a);
    return Object.assign({}, a, { status: APPT_NOSHOW, noShowAt: iso, autoNoShow: true });
  });
  if (!hit.length) return 0;
  DB.set("appointments", next);
  const c = new Date();
  c.setDate(c.getDate() - 30);
  const cut = c.getFullYear() + "-" + String(c.getMonth() + 1).padStart(2, "0") + "-" + String(c.getDate()).padStart(2, "0");
  const recent = hit.filter((a) => a.date >= cut).length;
  if (recent && typeof notify === "function")
    notify({ to: "reception", type: "appt", text: recent + " موعد لم يحضر أصحابها — للاتصال بهم ومتابعتهم", link: "appointments.html#noshow" });
  return hit.length;
}
function money(n) {
  return Number(n || 0).toLocaleString("en-US");
}

/* ---------- مكتبة الأيقونات (SVG مضمنة بأسلوب Lucide) ---------- */
const ICONS = {
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  calendar:
    '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  receipt:
    '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11"/>',
  stethoscope:
    '<path d="M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
  building:
    '<path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01"/>',
  wrench:
    '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
  graduation:
    '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/>',
  banknote:
    '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  "heart-pulse":
    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  phone:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  "eye-off":
    '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24M10.73 5.08A10.4 10.4 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.39-1.61M2 2l20 20"/>',
  printer:
    '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  "log-out":
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  "chevron-left": '<path d="m15 18-6-6 6-6"/>',
  "chevron-right": '<path d="m9 18 6-6-6-6"/>',
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  alert:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"/><path d="M12 9v4M12 17h.01"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  pill: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z"/><path d="m8.5 8.5 7 7"/>',
  flask:
    '<path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"/><path d="M8.5 2h7M7 16h10"/>',
  clipboard:
    '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
  package:
    '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  play: '<path d="m6 3 14 9-14 9z"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  "file-text":
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  activity:
    '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  box: '<path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62L18.3 8.9A1 1 0 0 0 17.5 8.5H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  trash:
    '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
};
/* ---------- واتساب وتذكير المواعيد ---------- */
ICONS.whatsapp = '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>';
const WA_CC_KEY = "clinic_cc", WA_TPL_KEY = "clinic_remind_tpl";
function waCC() {
  try { return String(localStorage.getItem(WA_CC_KEY) || "").replace(/\D/g, "") || "970"; } catch (e) { return "970"; }
}
// رقم دولي لـ wa.me (أرقام فقط). الرقم المحلي (يبدأ بـ 0) يأخذ رمز الدولة المحفوظ. غير صالح = ""
function waNumber(raw) {
  let d = String(raw == null ? "" : raw)
    .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
    .replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 1776);
  const intl = /^\s*\+/.test(d);
  d = d.replace(/\D/g, "");
  if (!d) return "";
  if (!intl) {
    if (d.startsWith("00")) d = d.slice(2);
    else if (d.startsWith("0")) d = waCC() + d.slice(1);
    else if (d.length <= 9) d = waCC() + d;
  }
  return d.length >= 10 && d.length <= 15 ? d : "";
}
function waUrl(raw, text) {
  const n = waNumber(raw);
  return n ? "https://wa.me/" + n + "?text=" + encodeURIComponent(text || "") : "";
}
const REMIND_TPL_DEF = {
  ar: "مرحباً {name}،\nنذكّرك بموعدك في {clinic}:\n{day} {date} — الساعة {time}\nمع {doctor}\nنرجو الحضور قبل الموعد بـ 10 دقائق، وفي حال تعذّر الحضور يرجى إبلاغنا ليُعطى الموعد لغيرك. شكراً لكم.",
  en: "Hello {name},\nThis is a reminder of your appointment at {clinic}:\n{day} {date} at {time}\nWith {doctor}\nPlease arrive 10 minutes early. If you cannot make it, kindly let us know so we can offer the slot to someone else. Thank you.",
};
function remindTpl() {
  try { const s = localStorage.getItem(WA_TPL_KEY); if (s && s.trim()) return s; } catch (e) {}
  return REMIND_TPL_DEF[LANG === "en" ? "en" : "ar"];
}
function remindFill(tpl, a) {
  const p = DB.find("patients", a.patient) || {};
  const nm = String(p.name || "").trim();
  let day = "";
  try {
    day = new Date(a.date + "T00:00:00").toLocaleDateString(LANG === "en" ? "en-GB" : "ar-EG-u-nu-latn", { weekday: "long" });
  } catch (e) {}
  const vars = {
    name: nm, first: nm.split(/\s+/)[0] || "", doctor: nameOf("doctors", a.doctor) || "",
    day, date: a.date || "", time: a.time || "", clinic: brandName(LANG === "en" ? "the clinic" : "العيادة"),
  };
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}
const remindText = (a) => remindFill(remindTpl(), a);
// رسالة لمن تأخر عن موعده اليوم
function waLateText(a) {
  return remindFill(
    LANG === "en"
      ? "Hello {name}, your appointment today at {time} with {doctor} at {clinic} has started. Are you still coming?"
      : "مرحباً {name}، موعدك اليوم الساعة {time} مع {doctor} في {clinic} قد بدأ. هل ما زلت قادماً؟",
    a,
  );
}
// التذكير يُعدّ ساري المفعول فقط إن كان للموعد نفسه (إن نُقل الموعد يُعتبر غير مُذكَّر)
const remindStamp = (a) => a.date + " " + a.time;
const remindOf = (a) => !!(a && a.remindAt && a.remindFor === remindStamp(a));
const remindPending = (a) => !!(a && a.remindPendAt && a.remindPendFor === remindStamp(a));   // فُتحت المحادثة وبانتظار تأكيد الإرسال
// الضغط على زر واتساب: «بانتظار التأكيد» فقط. عند عودة الموظف إلى الصفحة يُسأل إن أُرسلت الرسالة فعلاً
function markRemindOpened(id, after) {
  const a = DB.find("appointments", id);
  if (!a) return;
  DB.update("appointments", id, { remindPendAt: new Date().toISOString(), remindPendFor: remindStamp(a) });
  if (after) after();
  const nm = nameOf("patients", a.patient) || "";
  let left = false;
  const stop = () => {
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", onBack);
  };
  const onBlur = () => { left = true; };
  const onVis = () => { if (document.visibilityState === "hidden") left = true; else onBack(); };
  const onBack = () => {
    if (!left) return;                                  // لم يغادر الصفحة بعد (تجاهل أي تركيز عارض)
    stop();
    setTimeout(() => {
      const x = DB.find("appointments", id);
      if (!x || !remindPending(x)) return;
      toast("هل أُرسلت رسالة التذكير إلى " + nm + "؟", "ok", { action: "تم الإرسال", ms: 20000, onAction: () => confirmReminded(id, after) });
    }, 300);
  };
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onBack);
}
function confirmReminded(id, after) {
  const a = DB.find("appointments", id);
  if (!a) return;
  const was = { remindAt: a.remindAt || null, remindBy: a.remindBy || "", remindFor: a.remindFor || "", remindCount: a.remindCount || 0, remindPendAt: a.remindPendAt || "", remindPendFor: a.remindPendFor || "" };
  DB.update("appointments", id, { remindAt: new Date().toISOString(), remindBy: (me() || {}).fullName || "", remindFor: remindStamp(a), remindCount: (a.remindCount || 0) + 1, remindPendAt: "", remindPendFor: "" });
  if (after) after();
  toast("سُجّل تذكير " + (nameOf("patients", a.patient) || ""), "ok", {
    action: "تراجع", ms: 6000,
    onAction: () => { DB.update("appointments", id, was); if (after) after(); },
  });
}
function cancelRemindPending(id, after) {
  DB.update("appointments", id, { remindPendAt: "", remindPendFor: "" });
  if (after) after();
}
function icon(name, size) {
  const s = size ? ` style="width:${size}px;height:${size}px"` : "";
  return `<svg class="i"${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}
// يستبدل <i data-icon="plus"></i> بالأيقونة (آمن للاستدعاء المتكرر)
function hydrateIcons(root) {
  (root || document)
    .querySelectorAll("i[data-icon]")
    .forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
}

/* ---------- حالة فارغة مرسومة ---------- */
// cols: عدد الأعمدة، ic: اسم الأيقونة، focus: id عنصر يُركَّز عليه عند الضغط على زر الإجراء
function emptyRow(cols, ic, title, hint, actionText, focus) {
  return `<tr><td class="empty" colspan="${cols}"><div class="empty-state">
    <div class="es-art"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="r1" cx="60" cy="60" r="52"/><circle class="r2" cx="60" cy="60" r="38"/></svg>${icon(ic)}</div>
    <div class="es-title">${esc(title)}</div>${hint ? `<div class="es-hint">${esc(hint)}</div>` : ""}
    ${actionText ? `<button type="button" class="btn btn-primary btn-sm" data-focus="${esc(focus || "")}">${icon("plus")} ${esc(actionText)}</button>` : ""}
  </div></td></tr>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-focus]");
  if (!b) return;
  const el = $(b.dataset.focus);
  if (!el) return;
  if (el.tagName === "BUTTON") el.click();
  else {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus();
  }
});

/* ---------- الثيم (فاتح / داكن) ---------- */
function getTheme() {
  try {
    return (
      localStorage.getItem("clinic_theme") ||
      (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light")
    );
  } catch (e) {
    return "light";
  }
}
function applyTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  try {
    localStorage.setItem("clinic_theme", t);
  } catch (e) {}
  const b = document.getElementById("themeBtn");
  if (b) {
    b.firstElementChild.innerHTML = icon(t === "dark" ? "sun" : "moon");
    b.title = t === "dark" ? "الوضع الفاتح" : "الوضع الداكن";
  }
}
document.documentElement.setAttribute("data-theme", getTheme());

/* رقم الدور = ترتيب حجز الموعد في ذلك اليوم لذلك الطبيب (ثابت، لا يتغير بالإلغاء) — نفس منطق شاشة الطابور (queue.js) */
function apptTicket(a) {
  if (!a) return 0;
  const mine = DB.get("appointments").filter((x) => x.date === a.date && String(x.doctor) === String(a.doctor)).sort((x, y) => Number(x.id) - Number(y.id));
  return mine.findIndex((x) => String(x.id) === String(a.id)) + 1;
}

/* شارات المريض (تظهر بجانب اسمه في الحجز والبحث): مدين بمبلغ X · أول زيارة · عنده حساسية · عيد ميلاده اليوم
   const badgesOf = patientBadger();  ثم  badgesOf(patientId)  → HTML (نص فارغ إن لا شارات).
   تُبنى الفهارس مرة واحدة لكل استدعاء patientBadger() فاستعمله مرة لكل رسم للقائمة.
   الخصوصية: «مدين» لمن يملك صلاحية الفواتير فقط، «حساسية» و«عيد الميلاد» حسب FIELD_ACCESS (حقل allergies / birth). */
function patientBadger() {
  const day = today(), md = day.slice(5);
  const showDebt = can("invoices"), showAll = fieldAllowed("patient", "allergies"), showBirth = fieldAllowed("patient", "birth");
  const owed = new Map(), seen = new Set(), pats = new Map();
  DB.get("patients").forEach((p) => pats.set(String(p.id), p));
  if (showDebt)
    DB.get("invoices").forEach((i) => {
      if (i.situation === "ملغية") return;
      const r = Math.max(0, Number(i.sum || 0) - Number(i.discount || 0) - Number(i.returned || 0) - Number(i.paid || 0));   // = invRemaining (flow.js)
      if (r > 0) owed.set(String(i.patient), (owed.get(String(i.patient)) || 0) + r);
    });
  // «أول زيارة»: لا كشف ولا حضور في يوم سابق لليوم (كشف اليوم نفسه لا يُلغي الشارة)
  DB.get("visits").forEach((v) => { if (v.date && v.date < day) seen.add(String(v.patient)); });
  DB.get("appointments").forEach((a) => { if (a.status === "تم الحضور" && a.date < day) seen.add(String(a.patient)); });
  const NONE = /^(لا|لايوجد|لا يوجد|لا شيء|لاشيء|ما في|-|—|\.|none|no|nil|n\/a)$/i;
  const b = (cls, ic, txt, title) => `<span class="badge pb ${cls}"${title ? ` title="${esc(title)}"` : ""}>${icon(ic, 12)} ${esc(txt)}</span>`;
  return (pid) => {
    const p = pats.get(String(pid));
    if (!p) return "";
    const out = [], k = String(pid), al = String(p.allergies || "").trim();
    if (regIncomplete(p)) out.push(b("orange", "alert", "تسجيل ناقص", "حجز أونلاين: أكمل بيانات المريض قبل تسجيل الحضور"));
    if (owed.has(k)) out.push(b("red", "banknote", "مدين بمبلغ " + money(owed.get(k)), "مجموع المتبقي على فواتيره غير المسدّدة"));
    if (!seen.has(k)) out.push(b("blue", "star", "أول زيارة"));
    if (showAll && al && !NONE.test(al.replace(/\s+/g, " "))) out.push(b("orange", "alert", "عنده حساسية", al));
    if (showBirth && p.birth && String(p.birth).slice(5, 10) === md) out.push(b("purple", "gift", "عيد ميلاده اليوم"));
    return out.length ? `<span class="pbs">${out.join("")}</span>` : "";
  };
}

/* تذكرة الدور المطبوعة عند حضور المريض (apptslip.html?id=..&ticket=1)
   تُطبع تلقائياً من شاشة الاستقبال عند تسجيل «حضر/وصل» دون مغادرة الصفحة (iframe مخفي).
   تُوقَف من الإعدادات (clinic_queue_ticket = 0). لا تُطبع من حساب الطبيب ولا لمواعيد غير اليوم. */
function queueTicketAuto() {
  try { return localStorage.getItem("clinic_queue_ticket") !== "0"; } catch (e) { return true; }
}
function printQueueTicket(a) {
  try {
    const u = me();
    if (!a || !u || u.role === "doctor" || !can("appointments") || !queueTicketAuto() || a.date !== today()) return;
    const old = $("qtFrame");
    if (old) old.remove();
    const f = document.createElement("iframe");
    f.id = "qtFrame";
    f.setAttribute("aria-hidden", "true");
    f.tabIndex = -1;
    f.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none";
    f.src = "apptslip.html?id=" + encodeURIComponent(a.id) + "&ticket=1&auto=1";
    document.body.appendChild(f);
    setTimeout(() => { if (f.parentNode) f.remove(); }, 120000);   // احتياط إن لم يصل حدث afterprint
  } catch (e) {}
}
