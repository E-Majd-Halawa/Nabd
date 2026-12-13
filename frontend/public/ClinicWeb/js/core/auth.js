"use strict";
/* app/auth.js – تسجيل الدخول + الصلاحيات + خصوصية الحقول (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- تسجيل الدخول / الخروج + الصلاحيات ---------- */
// Server-backed deployments must authenticate against the API (JWT + RBAC on the server).
// Mark the document with <meta name="nabd-server-auth" content="1"> (or set
// window.NABD_SERVER_AUTH = true) to disable the legacy localStorage credential store so a
// local password match can never silently grant a role that the server would reject.
function serverAuthRequired() {
  try {
    if (typeof window !== "undefined" && window.NABD_SERVER_AUTH === true) return true;
    if (typeof NabdAPI !== "undefined" && NabdAPI.isServer()) return true;
    const m =
      typeof document !== "undefined" &&
      document.querySelector('meta[name="nabd-server-auth"]');
    return !!m && String(m.getAttribute("content")) === "1";
  } catch (e) {
    return false;
  }
}
// الجلسة تحفظ رقم المستخدم فقط؛ الدور يُقرأ من قاعدة البيانات في كل تحميل صفحة
// (فتعديل المدير لدور مستخدم أو تعطيل حسابه يسري فوراً)
function currentUser() {
  if (serverAuthRequired()) {
    const s = typeof NabdAPI !== "undefined" ? NabdAPI.session() : null;
    if (!s || !ROLES[s.role]) return null;
    return {
      id: s.id,
      name: s.username,
      fullName: s.fullName || s.username,
      role: s.role,
      doctorId: s.doctorId || null,
    };
  }
  try {
    const s = JSON.parse(sessionStorage.getItem("clinic_user"));
    if (!s) return null;
    const u = DB.find("users", s.id);
    if (!u || u.active === false || !ROLES[u.role]) {
      sessionStorage.removeItem("clinic_user");
      return null;
    }
    return {
      id: u.id,
      name: u.name,
      fullName: u.fullName || u.name,
      role: u.role,
      doctorId: u.doctorId || null,
    };
  } catch (e) {
    return null;
  }
}
let _me; // نسخة مخزنة طوال عمر الصفحة (can() تُستدعى كثيراً)
const me = () => (_me === undefined ? (_me = currentUser()) : _me);
function can(p) {
  const u = me();
  if (!u) return false;
  const l = PERMS[u.role] || [];
  return l.includes("*") || l.includes(p);
}
const homeFor = (role) => (ROLES[role] || {}).home || "dashboard.html";
function login(name, pass) {
  // In a server-backed environment the local credential store is not authoritative.
  if (serverAuthRequired()) {
    if (typeof NabdAPI === "undefined") return { ok: false, reason: "server_auth" };
    return NabdAPI.login(name, pass);
  }
  // When the backend is down, the local credential store must not grant a role
  // that the server would reject; block login and fall through to the "server
  // unavailable" message shown by the UI.
  if (window._nabdServerDown) return { ok: false, reason: "server_unavailable" };
  const u = DB.get("users").find((x) => x.name === name && x.password === pass);
  if (!u) return { ok: false, reason: "bad" };
  if (u.active === false) return { ok: false, reason: "inactive" };
  sessionStorage.setItem("clinic_user", JSON.stringify({ id: u.id }));
  return { ok: true };
}
function logout() {
  if (serverAuthRequired() && typeof NabdAPI !== "undefined") NabdAPI.logout();
  sessionStorage.removeItem("clinic_user");
  location.href = "login.html";
}

// تحويل مع إيقاف بقية سكربتات الصفحة بهدوء (بدون خطأ أحمر في الـ Console)
function halt(url) {
  location.replace(url);
  throw new Error("HALT");
}
addEventListener("error", (e) => {
  if (e.error && e.error.message === "HALT") e.preventDefault();
});

// نطاق الطبيب: يرى مواعيده ومرضاه فقط. باقي الأدوار ترى كل شيء
const ownDoctor = () => {
  const u = me();
  return u && u.role === "doctor" ? String(u.doctorId || 0) : null;
};
function scopedAppointments() {
  const d = ownDoctor();
  return DB.get("appointments").filter(
    (a) => d == null || String(a.doctor) === d,
  );
}
// المريض "مريض هذا الطبيب" إذا: (1) عنده موعد غير ملغي معه، أو (2) له عنده سجل سريري فعلي
// (زيارة / وصفة / طلب فحص / مستند). الموعد الملغى أو «لم يحضر» وحده لا يكشف اسم المريض للطبيب،
// ومن عالج المريض فعلاً يبقى يراه حتى لو نُقل موعده لطبيب آخر.
function doctorPatientIds(d) {
  const ids = new Set();
  DB.get("appointments").forEach((a) => {
    if (String(a.doctor) === d && a.status !== "ملغي" && a.status !== "لم يحضر") ids.add(String(a.patient));
  });
  ["visits", "rx", "labreqs", "docs"].forEach((t) =>
    DB.get(t).forEach((r) => {
      if (String(r.doctor) === d) ids.add(String(r.patient));
    }),
  );
  return ids;
}
function scopedPatients() {
  const d = ownDoctor();
  if (d == null) return DB.get("patients");
  const ids = doctorPatientIds(d);
  return DB.get("patients").filter((p) => ids.has(String(p.id)));
}

/* ---------- خصوصية الحقول (الجدول في permissions.js) ---------- */
function fieldAllowed(entity, field) {
  const u = me();
  if (!u) return false;
  const l = (FIELD_ACCESS[entity] || {})[u.role] || [];
  return l.includes("*") || l.includes(field);
}
// يعيد نسخة بدون الحقول المحجوبة عن دور المستخدم. only: الحقول الخاضعة للخصوصية (غيرها يمرّ كما هو)
function maskRecord(entity, rec, only) {
  const out = {};
  Object.keys(rec).forEach((k) => {
    if (k === "id" || (only && !only.includes(k)) || fieldAllowed(entity, k))
      out[k] = rec[k];
  });
  return out;
}
const VISIT_CLINICAL = [
  "complaint",
  "history",
  "vitals",
  "diagnosis",
  "notes",
  "followUp",
];
