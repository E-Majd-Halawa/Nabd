"use strict";
/* ==========================================================
   app.js  –  المكتبة المشتركة (قاعدة بيانات محلية + التخطيط + CRUD)
   البيانات تُخزن في localStorage بدل SQL Server
   ========================================================== */

/* ---------- قاعدة البيانات المحلية ---------- */
const DB = {
  get(t) {
    try {
      return JSON.parse(localStorage.getItem("clinic_" + t)) || [];
    } catch (e) {
      return [];
    }
  },
  set(t, v) {
    localStorage.setItem("clinic_" + t, JSON.stringify(v));
  },
  nextId(t) {
    const a = this.get(t);
    return a.length ? Math.max(...a.map((x) => Number(x.id))) + 1 : 1;
  },
  find(t, id) {
    return this.get(t).find((x) => String(x.id) === String(id));
  },
  insert(t, obj) {
    const a = this.get(t);
    if (obj.id == null) obj.id = this.nextId(t);
    a.push(obj);
    this.set(t, a);
    return obj;
  },
  update(t, id, obj) {
    const a = this.get(t).map((x) =>
      String(x.id) === String(id) ? Object.assign({}, x, obj, { id: x.id }) : x,
    );
    this.set(t, a);
  },
  remove(t, id) {
    this.set(
      t,
      this.get(t).filter((x) => String(x.id) !== String(id)),
    );
  },
};

const SCHEMA = 8;
// حسابات تجريبية (احذفها أو غيّر كلماتها قبل أي استخدام فعلي)
const DEMO_USERS = [
  { name: "admin", password: "admin", fullName: "مدير النظام", role: "admin" },
  {
    name: "reception",
    password: "reception",
    fullName: "موظف الاستقبال",
    role: "reception",
  },
  {
    name: "doctor1",
    password: "doctor1",
    fullName: "د. أحمد محمود",
    role: "doctor",
    doctorId: 1,
  },
  {
    name: "doctor2",
    password: "doctor2",
    fullName: "د. سارة خليل",
    role: "doctor",
    doctorId: 2,
  },
  {
    name: "pharmacy",
    password: "pharmacy",
    fullName: "الصيدلاني",
    role: "pharmacist",
  },
  { name: "lab", password: "lab", fullName: "فني المختبر", role: "lab" },
  { name: "purchasing", password: "purchasing", fullName: "مسؤول المشتريات واللوازم", role: "purchasing" },
];

// Server-backed deployments authenticate against the API (JWT + RBAC). In that
// mode the bundled demo accounts must never be seeded into localStorage.
function serverAuthEnabled() {
  try {
    if (typeof window !== "undefined" && window.NABD_SERVER_AUTH === true) return true;
    const m =
      typeof document !== "undefined" &&
      document.querySelector('meta[name="nabd-server-auth"]');
    return !!m && String(m.getAttribute("content")) === "1";
  } catch (e) {
    return false;
  }
}

// ترقية بيانات النسخة القديمة (group 1/2) إلى نظام الأدوار دون فقد أي بيانات
function migrate() {
  if (Number(localStorage.getItem("clinic_schema")) >= SCHEMA) return;
  const users = DB.get("users").map((u) => {
    if (u.role) return u;
    const { group, ...rest } = u;
    return Object.assign(rest, {
      role: group === 1 ? "admin" : "reception",
      fullName: rest.fullName || rest.name,
      active: rest.active !== false,
    });
  });
  if (!serverAuthEnabled()) {
    DEMO_USERS.forEach((d) => {
      if (users.some((u) => u.name === d.name)) return;
      if (d.doctorId && !DB.find("doctors", d.doctorId)) return;
      users.push(
        Object.assign(
          {
            id: Math.max(0, ...users.map((u) => Number(u.id))) + 1,
            active: true,
          },
          d,
        ),
      );
    });
  }
  DB.set("users", users);
  if (!serverAuthEnabled()) seedClinical();
  localStorage.setItem("clinic_schema", SCHEMA);
}

/* ---------- هوية العيادة (الاسم والشعار) — تُعدَّل من صفحة الإعدادات ----------
   name فارغ = يبقى الاسم الافتراضي لكل موضع. logo = صورة (data URL) أو فارغ = أيقونة النظام. */
const BRAND_KEY = "clinic_brand";
const WORK_DEF = { open: 9, close: 17 }; // ساعات الدوام والحجز الافتراضية (9ص–5م)
const _hr = (v, d) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 24 ? n : d; };
function getBrand() {
  try {
    const b = JSON.parse(localStorage.getItem(BRAND_KEY)) || {};
    let open = _hr(b.open, WORK_DEF.open), close = _hr(b.close, WORK_DEF.close);
    if (open >= close) { open = WORK_DEF.open; close = WORK_DEF.close; }
    return { name: String(b.name || ""), logo: String(b.logo || ""), phone: String(b.phone || ""), hours: String(b.hours || ""), hoursEn: String(b.hoursEn || ""), open, close };
  } catch (e) {
    return { name: "", logo: "", phone: "", hours: "", hoursEn: "", ...WORK_DEF };
  }
}
// ساعات الدوام الفعلية (أرقام صحيحة): مصدر واحد لنموذج الحجز العام وجسر موقع نبض وعرض الساعات في الموقع
const workHours = () => { const b = getBrand(); return { open: b.open, close: b.close }; };
function setBrand(b) {
  const o = {
    name: String(b.name || "").trim().slice(0, 60), logo: b.logo || "", phone: String(b.phone || "").trim().slice(0, 40),
    hours: String(b.hours || "").trim().slice(0, 120), hoursEn: String(b.hoursEn || "").trim().slice(0, 120),
    open: _hr(b.open, WORK_DEF.open), close: _hr(b.close, WORK_DEF.close),
  };
  if (o.open >= o.close) { o.open = WORK_DEF.open; o.close = WORK_DEF.close; }
  localStorage.setItem(BRAND_KEY, JSON.stringify(o));
  // نسخة عامة (بلا الشعار) في جدول settings: تُزامَن مع الخادم فيقرأ منها الحجز العام وموقع نبض
  DB.set("settings", [{ id: 1, phone: o.phone, hours: o.hours, hoursEn: o.hoursEn, open: o.open, close: o.close }]);
}
const brandName = (def) => getBrand().name || def;
// "نظام العيادات الطبية — المختبر" ← "<اسم العيادة> — المختبر"
const brandTitle = (s) => {
  const n = getBrand().name;
  return n ? String(s).replace(/^نظام العيادات( الطبية)?( الإلكترونية)?/, n) : s;
};
const brandLogo = (size) => {
  const l = getBrand().logo;
  return l ? `<img class="brand-img" src="${l}" alt="">` : icon("heart-pulse", size || 22);
};

// سطر "ساعات الدوام + الهاتف" لأسفل الصفحات (فارغ إن لم يُحدَّد شيء)
function brandFootHtml() {
  const b = getBrand();
  if (!b.phone && !b.hours) return "";
  const h = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  return (
    (b.hours ? `<span class="bf-i">${icon("clock", 15)}<span>${h(b.hours)}</span></span>` : "") +
    (b.phone ? `<a class="bf-i" href="tel:${h(b.phone.replace(/[^\d+]/g, ""))}">${icon("phone", 15)}<bdi dir="ltr">${h(b.phone)}</bdi></a>` : "")
  );
}
