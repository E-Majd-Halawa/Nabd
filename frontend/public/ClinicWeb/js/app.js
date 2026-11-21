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
  DB.set("users", users);
  seedClinical();
  localStorage.setItem("clinic_schema", SCHEMA);
}

// جداول المرحلة ب-هـ: الزيارات، الوصفات، المخزون، المختبر، الإشعارات (آمنة للاستدعاء المتكرر)
function seedClinical() {
  const ensure = (t, rows) => {
    if (localStorage.getItem("clinic_" + t) == null) DB.set(t, rows || []);
  };
  ["visits", "rx", "labreqs", "notifs", "stocklog", "purchases", "supplylog", "docs"].forEach((t) => ensure(t));   // docs: شهادات وإجازات وتحويلات
  // مهام وملاحظات الطبيب + قوالب التشخيص والوصفات (doctor:null = قالب مشترك للعيادة)
  ["doctasks", "docnotes", "waitlist"].forEach((t) => ensure(t));   // waitlist: قائمة انتظار المواعيد الملغاة
  ensure("dxtemplates", [
    { id: 1, doctor: null, name: "نزلة برد / زكام", complaint: "سيلان أنف وعطاس واحتقان مع سعال خفيف منذ يومين", history: "حرارة خفيفة، لا ضيق تنفس، لا ألم صدر", diagnosis: "التهاب الجهاز التنفسي العلوي (نزلة برد)", notes: "راحة، سوائل دافئة بكثرة، تجنّب التدخين. مراجعة إذا استمرت الأعراض أكثر من 7 أيام أو ارتفعت الحرارة.", followDays: 0 },
    { id: 2, doctor: null, name: "التهاب حلق / لوزتين", complaint: "ألم وصعوبة في البلع مع حرارة", history: "احمرار وتضخم اللوزتين، غدد رقبية متضخمة مؤلمة", diagnosis: "التهاب اللوزتين / البلعوم الحاد", notes: "غرغرة بماء دافئ ومالح، سوائل دافئة. إكمال المضاد كاملاً.", followDays: 5 },
    { id: 3, doctor: null, name: "التهاب المعدة / حموضة", complaint: "حرقة وألم في أعلى البطن بعد الأكل", history: "لا قيء دموي ولا براز أسود، لا فقدان وزن", diagnosis: "التهاب المعدة / ارتجاع معدي مريئي", notes: "تجنّب الحارّ والدسم والقهوة، وجبات صغيرة متكررة، عدم الاستلقاء بعد الأكل مباشرة.", followDays: 14 },
    { id: 4, doctor: null, name: "حساسية موسمية", complaint: "عطاس متكرر وحكّة في الأنف والعينين وسيلان مائي", history: "تتكرر الأعراض في نفس الموسم، لا حرارة", diagnosis: "التهاب الأنف التحسسي", notes: "تجنّب المثيرات (غبار، حبوب لقاح). غسل الأنف بمحلول ملحي.", followDays: 0 },
    { id: 5, doctor: null, name: "صداع توتري", complaint: "صداع ضاغط في الجبهة والرقبة", history: "يرتبط بالتوتر وقلة النوم، لا قيء ولا اضطراب رؤية", diagnosis: "صداع توتري", notes: "نوم كافٍ، ترطيب، تقليل الشاشات والتوتر. مراجعة عاجلة عند صداع مفاجئ شديد.", followDays: 7 },
    { id: 6, doctor: null, name: "متابعة ضغط الدم", complaint: "مراجعة دورية لارتفاع ضغط الدم", history: "الالتزام بالدواء، لا ألم صدر ولا دوخة", diagnosis: "ارتفاع ضغط الدم الأساسي — متابعة", notes: "تقليل الملح، نشاط بدني منتظم، قياس الضغط في المنزل وتسجيله.", followDays: 30 },
    { id: 7, doctor: null, name: "متابعة السكري", complaint: "مراجعة دورية لمرض السكري", history: "الالتزام بالحمية والدواء، لا أعراض نقص أو ارتفاع سكر", diagnosis: "داء السكري من النوع الثاني — متابعة", notes: "فحص سكر صائم وHbA1c، الحمية والمشي اليومي، فحص القدمين والعينين دورياً.", followDays: 30 },
    { id: 8, doctor: null, name: "التهاب مسالك بولية", complaint: "حرقة وتكرار في التبول", history: "لا حرارة عالية ولا ألم خاصرة", diagnosis: "التهاب المسالك البولية السفلية", notes: "إكثار السوائل. يُنصح بتحليل بول وزرع إن لم تتحسن الأعراض.", followDays: 7 }
  ]);
  ensure("rxtemplates", [
    { id: 1, doctor: null, name: "نزلة برد", items: [
      { name: "باراسيتامول", strength: "500 مج", units: 1, freq: "3 مرات يومياً", days: 3, note: "عند الحرارة أو الألم" },
      { name: "لوراتادين", strength: "10 مج", units: 1, freq: "مرة يومياً", days: 5, note: "مساءً" } ] },
    { id: 2, doctor: null, name: "ألم وحرارة", items: [
      { name: "باراسيتامول", strength: "500 مج", units: 1, freq: "3 مرات يومياً", days: 3, note: "بعد الأكل" },
      { name: "إيبوبروفين", strength: "400 مج", units: 1, freq: "3 مرات يومياً", days: 3, note: "بعد الأكل — يُتجنّب مع قرحة المعدة" } ] },
    { id: 3, doctor: null, name: "التهاب حلق (مضاد حيوي)", items: [
      { name: "أموكسيسيلين", strength: "500 مج", units: 1, freq: "3 مرات يومياً", days: 7, note: "إكمال المدة كاملة" },
      { name: "باراسيتامول", strength: "500 مج", units: 1, freq: "3 مرات يومياً", days: 3, note: "عند الألم أو الحرارة" } ] },
    { id: 4, doctor: null, name: "التهاب جيوب / صدر", items: [
      { name: "أوغمنتين", strength: "1 غ", units: 1, freq: "مرتين يومياً", days: 7, note: "مع الأكل" },
      { name: "باراسيتامول", strength: "500 مج", units: 1, freq: "3 مرات يومياً", days: 3, note: "عند اللزوم" } ] },
    { id: 5, doctor: null, name: "التهاب معدة / حموضة", items: [
      { name: "أوميبرازول", strength: "20 مج", units: 1, freq: "مرة يومياً", days: 14, note: "قبل الفطور بنصف ساعة" } ] },
    { id: 6, doctor: null, name: "حساسية موسمية", items: [
      { name: "لوراتادين", strength: "10 مج", units: 1, freq: "مرة يومياً", days: 10, note: "" } ] },
    { id: 7, doctor: null, name: "سكري — متابعة", items: [
      { name: "ميتفورمين", strength: "500 مج", units: 1, freq: "مرتين يومياً", days: 30, note: "مع الوجبات" } ] }
  ]);
  // المستلزمات والمشتريات
  ensure("suppliers", [
    { id: 1, name: "مورّد المستلزمات الطبية", phone: "", address: "", note: "", active: true },
  ]);
  ensure("supplies", [
    { id: 1, name: "قفازات طبية", category: "مستهلكات", unit: "علبة", qty: 20, min: 5, cost: 25, supplier: 1, active: true },
    { id: 2, name: "كمامات", category: "مستهلكات", unit: "علبة", qty: 15, min: 5, cost: 12, supplier: 1, active: true },
    { id: 3, name: "شاش وضمادات", category: "مستهلكات", unit: "عبوة", qty: 30, min: 10, cost: 4, supplier: 1, active: true },
    { id: 4, name: "ورق طباعة A4", category: "قرطاسية", unit: "رزمة", qty: 8, min: 3, cost: 18, supplier: "", active: true },
  ]);
  ensure("medicines", [
    {
      id: 1,
      name: "باراسيتامول",
      form: "أقراص",
      strength: "500 مج",
      qty: 200,
      min: 40,
      price: 5,
      expiry: "2027-08-01",
      keys: "",
      active: true,
    },
    {
      id: 2,
      name: "أموكسيسيلين",
      form: "كبسولات",
      strength: "500 مج",
      qty: 80,
      min: 30,
      price: 18,
      expiry: "2027-03-15",
      keys: "بنسلين, أموكسيسيلين",
      active: true,
    },
    {
      id: 3,
      name: "أوغمنتين",
      form: "أقراص",
      strength: "1 غ",
      qty: 60,
      min: 20,
      price: 35,
      expiry: "2027-01-10",
      keys: "بنسلين, أموكسيسيلين",
      active: true,
    },
    {
      id: 4,
      name: "إيبوبروفين",
      form: "أقراص",
      strength: "400 مج",
      qty: 120,
      min: 30,
      price: 8,
      expiry: "2027-06-30",
      keys: "إيبوبروفين, أسبرين, مضادات الالتهاب",
      active: true,
    },
    {
      id: 5,
      name: "أزيثروميسين",
      form: "أقراص",
      strength: "500 مج",
      qty: 40,
      min: 15,
      price: 28,
      expiry: "2027-04-20",
      keys: "أزيثروميسين, ماكرولايد",
      active: true,
    },
    {
      id: 6,
      name: "ميتفورمين",
      form: "أقراص",
      strength: "500 مج",
      qty: 150,
      min: 40,
      price: 10,
      expiry: "2027-09-12",
      keys: "",
      active: true,
    },
    {
      id: 7,
      name: "أوميبرازول",
      form: "كبسولات",
      strength: "20 مج",
      qty: 90,
      min: 30,
      price: 12,
      expiry: "2027-05-05",
      keys: "",
      active: true,
    },
    {
      id: 8,
      name: "لوراتادين",
      form: "أقراص",
      strength: "10 مج",
      qty: 70,
      min: 20,
      price: 7,
      expiry: "2027-07-01",
      keys: "",
      active: true,
    },
    {
      id: 9,
      name: "سيتريزين شراب",
      form: "شراب",
      strength: "100 مل",
      qty: 25,
      min: 10,
      price: 14,
      expiry: "2026-12-01",
      keys: "",
      active: true,
    },
    {
      id: 10,
      name: "فنتولين بخاخ",
      form: "بخاخ",
      strength: "100 مكغ",
      qty: 8,
      min: 10,
      price: 22,
      expiry: "2027-02-28",
      keys: "",
      active: true,
    },
    {
      id: 11,
      name: "مصل ملحي 0.9%",
      form: "محلول",
      strength: "500 مل",
      qty: 12,
      min: 10,
      price: 6,
      expiry: "2026-09-30",
      keys: "",
      active: true,
    },
    {
      id: 12,
      name: "كريم هيدروكورتيزون",
      form: "كريم",
      strength: "1%",
      qty: 30,
      min: 10,
      price: 11,
      expiry: "2027-10-10",
      keys: "كورتيزون",
      active: true,
    },
  ]);
  ensure("labtests", [
    {
      id: 1,
      name: "سكر صائم (FBS)",
      category: "كيمياء حيوية",
      unit: "mg/dL",
      low: 70,
      high: 100,
      price: 10,
      kind: "num",
      active: true,
    },
    {
      id: 2,
      name: "سكر تراكمي (HbA1c)",
      category: "كيمياء حيوية",
      unit: "%",
      low: 4,
      high: 5.6,
      price: 35,
      kind: "num",
      active: true,
    },
    {
      id: 3,
      name: "كوليسترول كلي",
      category: "كيمياء حيوية",
      unit: "mg/dL",
      low: 0,
      high: 200,
      price: 20,
      kind: "num",
      active: true,
    },
    {
      id: 4,
      name: "دهون ثلاثية (TG)",
      category: "كيمياء حيوية",
      unit: "mg/dL",
      low: 0,
      high: 150,
      price: 20,
      kind: "num",
      active: true,
    },
    {
      id: 5,
      name: "هيموغلوبين (Hb)",
      category: "دم",
      unit: "g/dL",
      low: 12,
      high: 16,
      price: 8,
      kind: "num",
      active: true,
    },
    {
      id: 6,
      name: "كريات بيضاء (WBC)",
      category: "دم",
      unit: "×10³/µL",
      low: 4,
      high: 11,
      price: 8,
      kind: "num",
      active: true,
    },
    {
      id: 7,
      name: "صفيحات (PLT)",
      category: "دم",
      unit: "×10³/µL",
      low: 150,
      high: 400,
      price: 8,
      kind: "num",
      active: true,
    },
    {
      id: 8,
      name: "كرياتينين",
      category: "كيمياء حيوية",
      unit: "mg/dL",
      low: 0.6,
      high: 1.3,
      price: 12,
      kind: "num",
      active: true,
    },
    {
      id: 9,
      name: "يوريا",
      category: "كيمياء حيوية",
      unit: "mg/dL",
      low: 15,
      high: 45,
      price: 12,
      kind: "num",
      active: true,
    },
    {
      id: 10,
      name: "إنزيم الكبد ALT",
      category: "كيمياء حيوية",
      unit: "U/L",
      low: 0,
      high: 41,
      price: 12,
      kind: "num",
      active: true,
    },
    {
      id: 11,
      name: "الغدة الدرقية TSH",
      category: "هرمونات",
      unit: "mIU/L",
      low: 0.4,
      high: 4,
      price: 30,
      kind: "num",
      active: true,
    },
    {
      id: 12,
      name: "فيتامين د",
      category: "هرمونات",
      unit: "ng/mL",
      low: 30,
      high: 100,
      price: 45,
      kind: "num",
      active: true,
    },
    {
      id: 13,
      name: "CRP",
      category: "مناعة",
      unit: "mg/L",
      low: 0,
      high: 5,
      price: 20,
      kind: "num",
      active: true,
    },
    {
      id: 14,
      name: "فحص بول عام",
      category: "بول",
      unit: "",
      low: "",
      high: "",
      price: 10,
      kind: "text",
      active: true,
    },
  ]);
}

function seed() {
  if (localStorage.getItem("clinic_seeded")) return migrate();
  DB.set(
    "users",
    DEMO_USERS.map((u, i) => Object.assign({ id: i + 1, active: true }, u)),
  );
  DB.set("clinics", [
    { id: 1, name: "عيادة الباطنية", active: true },
    { id: 2, name: "عيادة الأسنان", active: true },
    { id: 3, name: "عيادة الأطفال", active: true },
  ]);
  DB.set("specialties", [
    { id: 1, name: "باطنية" },
    { id: 2, name: "أسنان" },
    { id: 3, name: "أطفال" },
  ]);
  DB.set("nationalities", [
    { id: 1, name: "فلسطيني" },
    { id: 2, name: "أردني" },
    { id: 3, name: "مصري" },
    { id: 4, name: "سوري" },
  ]);
  DB.set("doctors", [
    { id: 1, name: "د. أحمد محمود", specialty: 1, clinic: 1, active: true },
    { id: 2, name: "د. سارة خليل", specialty: 2, clinic: 2, active: true },
    { id: 3, name: "د. خالد يوسف", specialty: 3, clinic: 3, active: true },
  ]);
  DB.set("services", [
    { id: 1, name: "كشف", price: 50 },
    { id: 2, name: "تحليل دم", price: 30 },
    { id: 3, name: "أشعة", price: 80 },
    { id: 4, name: "تنظيف أسنان", price: 100 },
  ]);
  DB.set("patients", []);
  DB.set("invoices", []);
  DB.set("appointments", []);
  seedClinical();
  localStorage.setItem("clinic_seeded", "1");
  localStorage.setItem("clinic_schema", SCHEMA);
}
seed();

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
function money(n) {
  return Number(n || 0).toLocaleString("en-US");
}

/* ---------- مكتبة الأيقونات (SVG مضمنة بأسلوب Lucide) ---------- */
const ICONS = {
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

/* ---------- الإشعارات ---------- */
// تُكدَّس الإشعارات فوق بعضها (حتى 4) وكل واحد يختفي بمؤقته الخاص
// opts: { action:'تراجع', onAction:fn, ms:6000 }
function toast(msg, type, opts) {
  opts = opts || {};
  let box = $("toasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "toasts";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    document.body.appendChild(box);
  }
  const ms = opts.ms || 2600;
  // نفس الرسالة مكررة: لا نضيف نسخة جديدة، بل نُعيد تشغيل المؤقت ونعرض عدّاداً
  const dup = [...box.children].find(
    (x) =>
      x.dataset.key === type + "|" + msg &&
      !opts.action &&
      !x.querySelector(".t-act"),
  );
  if (dup) {
    const n = (+dup.dataset.n || 1) + 1;
    dup.dataset.n = n;
    let c = dup.querySelector(".tc");
    if (!c) {
      c = document.createElement("b");
      c.className = "tc";
      dup.querySelector(".tm").after(c);
    }
    c.textContent = "×" + n;
    clearTimeout(dup._tm);
    dup._tm = setTimeout(() => closeToast(dup), ms);
    const bar = dup.querySelector(".bar");
    bar.style.animation = "none";
    void bar.offsetWidth;
    bar.style.animation = "";
    return;
  }
  const el = document.createElement("div");
  el.className = "toast-i " + (type || "") + (opts.action ? " has-act" : "");
  el.dataset.key = type + "|" + msg;
  el.innerHTML =
    `<span class="ti">${icon(type === "ok" ? "check" : type === "err" ? "x" : "info")}</span><span class="tm">${esc(msg)}</span>` +
    (opts.action
      ? `<button type="button" class="t-act">${icon("undo")} ${esc(opts.action)}</button>`
      : "") +
    `<button type="button" class="t-x" aria-label="إغلاق">×</button><i class="bar" style="animation-duration:${ms}ms"></i>`;
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  [...box.children]
    .slice(0, Math.max(0, box.children.length - 4))
    .forEach((x) => closeToast(x, true));
  el._tm = setTimeout(() => closeToast(el), ms);
  el.querySelector(".t-x").onclick = () => closeToast(el);
  el.onmouseenter = () => {
    clearTimeout(el._tm);
    el.classList.add("hold");
  };
  el.onmouseleave = () => {
    el.classList.remove("hold");
    el._tm = setTimeout(() => closeToast(el), 1500);
  };
  if (opts.action)
    el.querySelector(".t-act").onclick = () => {
      closeToast(el);
      opts.onAction && opts.onAction();
    };
}
function closeToast(el, now) {
  if (!el || el._closing) return;
  el._closing = true;
  clearTimeout(el._tm);
  if (now) return el.remove();
  el.classList.remove("show");
  el.classList.add("out");
  setTimeout(() => el.remove(), 260);
}

/* ---------- قوالب الطباعة المشتركة (فاتورة / مختبر / وصفة) ---------- */
// رأس موحّد: شعار + اسم العيادة + عنوان المستند + رقمه وتاريخه
function sheetHead(title, sub, no, dateTxt) {
  return `<header class="sh-head"><div class="sh-brand"><span class="sh-logo">${icon("heart-pulse")}</span><div><h2>${esc(title)}</h2><div class="sh-sub">${esc(sub)}</div></div></div>
    <div class="sh-no"><strong>${esc(no)}</strong><span>${esc(dateTxt || "")}</span></div></header>`;
}
// تذييل موحّد: من طبع ومتى + سطر توقيع اختياري
function sheetFoot(opts) {
  opts = opts || {};
  const u = me();
  return `${opts.sign ? `<div class="sign-row">${opts.sign}</div>` : ""}${opts.note ? `<p class="sh-note">${esc(opts.note)}</p>` : ""}
    <footer class="sh-foot"><span>نظام العيادات الطبية</span><span>طُبع بواسطة ${esc(u ? u.fullName : "")} · ${esc(new Date().toLocaleString("ar-EG-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }))}</span></footer>`;
}

/* ---------- تطبيع النص العربي للبحث (تشكيل، همزات، ة/ه، ى/ي) ---------- */
function norm(s) {
  return String(s == null ? "" : s)
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}
// تظليل الجزء المطابق مع الحفاظ على النص الأصلي
function highlight(label, q) {
  const nq = norm(q).trim();
  if (!nq) return esc(label);
  let n = "",
    map = [];
  [...label].forEach((ch, i) => {
    const c = norm(ch);
    for (const x of c) {
      n += x;
      map.push(i);
    }
  });
  const idx = n.indexOf(nq);
  if (idx < 0) return esc(label);
  const chars = [...label],
    a = map[idx],
    b = map[idx + nq.length - 1] + 1;
  return (
    esc(chars.slice(0, a).join("")) +
    "<mark>" +
    esc(chars.slice(a, b).join("")) +
    "</mark>" +
    esc(chars.slice(b).join(""))
  );
}

/* ---------- ترتيب الجداول + ترقيم الصفحات ---------- */
// o: { table, keys:[مفتاح|null لكل عمود], get:{مفتاح:دالة}, onChange, size, sizes }
function tableView(o) {
  const sizes = o.sizes || [10, 25, 50];
  const st = { key: null, dir: 1, page: 1, size: o.size || sizes[0] };
  const _sk = "clinic_tv_" + location.pathname + "_" + (o.table.id || ""); // حفظ الترتيب والصفحة عند الرجوع
  try {
    const sv = JSON.parse(sessionStorage.getItem(_sk) || "null");
    if (sv && (!sv.size || sizes.includes(sv.size))) Object.assign(st, sv);
  } catch (e) {}
  let focus = null;
  const host = o.table.closest(".card") || o.table.parentNode;
  const pager = document.createElement("div");
  pager.className = "pager";
  pager.hidden = true;
  host.appendChild(pager);
  const ths = () => o.table.querySelectorAll("thead th");

  ths().forEach((th, i) => {
    const k = o.keys[i];
    if (!k) return;
    th.classList.add("sortable");
    th.tabIndex = 0;
    const go = () => {
      if (st.key !== k) {
        st.key = k;
        st.dir = 1;
      } else if (st.dir === 1) st.dir = -1;
      else {
        st.key = null;
        st.dir = 1;
      }
      st.page = 1;
      o.onChange();
    };
    th.onclick = go;
    th.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go();
      }
    };
  });
  function paintHead() {
    ths().forEach((th, i) => {
      const k = o.keys[i];
      if (!k) return;
      const on = st.key === k;
      th.dataset.dir = on ? (st.dir === 1 ? "asc" : "desc") : "";
      th.setAttribute(
        "aria-sort",
        on ? (st.dir === 1 ? "ascending" : "descending") : "none",
      );
    });
  }
  const cmp = (a, b) => {
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (typeof a === "boolean" || typeof b === "boolean")
      return (a ? 1 : 0) - (b ? 1 : 0);
    return String(a == null ? "" : a).localeCompare(
      String(b == null ? "" : b),
      "ar",
      { numeric: true },
    );
  };
  function drawPager(total, pages, from) {
    if (total <= sizes[0]) {
      pager.hidden = true;
      pager.innerHTML = "";
      return;
    }
    pager.hidden = false;
    const to = Math.min(total, from + st.size),
      nums = [];
    for (let p = 1; p <= pages; p++) {
      if (p === 1 || p === pages || Math.abs(p - st.page) <= 1) nums.push(p);
      else if (nums[nums.length - 1] !== "…") nums.push("…");
    }
    pager.innerHTML = `<div class="pg-info">عرض ${from + 1}–${to} من ${total}</div>
       <div class="pg-btns">
         <button type="button" class="pg-b" data-p="${st.page - 1}" ${st.page === 1 ? "disabled" : ""} aria-label="السابق">${icon("chevron-right")}</button>
         ${nums
           .map((n) =>
             n === "…"
               ? '<span class="pg-gap">…</span>'
               : `<button type="button" class="pg-b${n === st.page ? " on" : ""}" data-p="${n}"${n === st.page ? ' aria-current="page"' : ""}>${n}</button>`,
           )
           .join("")}
         <button type="button" class="pg-b" data-p="${st.page + 1}" ${st.page === pages ? "disabled" : ""} aria-label="التالي">${icon("chevron-left")}</button>
       </div>
       <label class="pg-size">الصفوف <select class="form-control">${sizes.map((s) => `<option${s === st.size ? " selected" : ""}>${s}</option>`).join("")}</select></label>`;
  }
  pager.onclick = (e) => {
    const b = e.target.closest("[data-p]");
    if (!b || b.disabled) return;
    st.page = Number(b.dataset.p);
    o.onChange();
  };
  pager.onchange = (e) => {
    if (e.target.tagName === "SELECT") {
      st.size = Number(e.target.value);
      st.page = 1;
      o.onChange();
    }
  };

  return {
    st,
    resetPage() {
      st.page = 1;
    },
    focusId(id) {
      focus = id;
    }, // الانتقال لصفحة السجل في العرض التالي
    process(rows) {
      const r = rows.slice();
      if (st.key) {
        const g = (o.get && o.get[st.key]) || ((x) => x[st.key]);
        r.sort((a, b) => st.dir * cmp(g(a), g(b)));
      }
      if (focus != null) {
        const i = r.findIndex((x) => String(x.id) === String(focus));
        if (i >= 0) st.page = Math.floor(i / st.size) + 1;
        focus = null;
      }
      const pages = Math.max(1, Math.ceil(r.length / st.size));
      st.page = Math.min(Math.max(1, st.page), pages);
      const from = (st.page - 1) * st.size;
      paintHead();
      drawPager(r.length, pages, from);
      try {
        sessionStorage.setItem(
          _sk,
          JSON.stringify({
            key: st.key,
            dir: st.dir,
            page: st.page,
            size: st.size,
          }),
        );
      } catch (e) {}
      return r.slice(from, from + st.size);
    },
  };
}

/* ---------- Combobox: قائمة قابلة للكتابة والبحث فوق <select> ---------- */
// opts: { refill: دالة تعيد تعبئة الـ select من قاعدة البيانات عند الفتح }
let _cbN = 0;
function combobox(sel, opts) {
  opts = opts || {};
  if (sel._combo) return sel._combo;
  const uid = "cb" + ++_cbN;
  const wrap = document.createElement("div");
  wrap.className = "combo";
  const input = document.createElement("input");
  input.className = "form-control";
  input.type = "text";
  input.autocomplete = "off";
  input.id = uid;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", uid + "_l");
  const lbl =
    sel.closest(".form-group") &&
    sel.closest(".form-group").querySelector("label");
  if (lbl) {
    lbl.setAttribute("for", uid);
  }
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "combo-clear";
  clear.setAttribute("aria-label", "مسح الاختيار");
  clear.innerHTML = icon("x", 14);
  const caret = document.createElement("span");
  caret.className = "combo-caret";
  caret.innerHTML = icon("chevron-down");
  const list = document.createElement("ul");
  list.className = "combo-list";
  list.id = uid + "_l";
  list.setAttribute("role", "listbox");
  sel.style.display = "none";
  sel.after(wrap);
  wrap.append(input, clear, caret, list);

  // الـ value البرمجي (sel.value = ...) يحدّث النص الظاهر أيضاً
  const nat = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    "value",
  );
  Object.defineProperty(sel, "value", {
    get() {
      return nat.get.call(this);
    },
    set(v) {
      nat.set.call(this, v);
      sync();
    },
    configurable: true,
  });

  let isOpen = false,
    act = -1,
    filtered = [];
  const hasPh = () => [...sel.options].some((o) => o.value === "");
  const curLabel = () => {
    const o = sel.options[sel.selectedIndex];
    return o && o.value !== "" ? o.textContent : "";
  };
  const items = () =>
    [...sel.options]
      .filter((o) => o.value !== "")
      .map((o) => ({ value: o.value, label: o.textContent }));
  function sync() {
    input.value = curLabel();
    const ph = [...sel.options].find((o) => o.value === "");
    input.placeholder = ph
      ? ph.textContent
      : opts.placeholder || "اكتب للبحث...";
    wrap.classList.toggle("has-val", !!input.value && hasPh());
  }
  function paint() {
    [...list.children].forEach((li, k) => {
      li.classList.toggle("act", k === act);
      if (k === act) {
        li.scrollIntoView({ block: "nearest" });
        input.setAttribute("aria-activedescendant", li.id);
      }
    });
  }
  function render(q) {
    const nq = norm(q).trim();
    filtered = items().filter((i) => !nq || norm(i.label).includes(nq));
    list.innerHTML = filtered.length
      ? filtered
          .map(
            (i, k) =>
              `<li role="option" id="${uid}_${k}" data-v="${esc(i.value)}" aria-selected="${String(i.value) === String(sel.value)}" class="${String(i.value) === String(sel.value) ? "sel" : ""}">${highlight(i.label, q)}</li>`,
          )
          .join("")
      : '<li class="combo-empty" role="presentation">لا توجد نتائج مطابقة</li>';
    act = filtered.length
      ? Math.max(
          0,
          filtered.findIndex((i) => String(i.value) === String(sel.value)),
        )
      : -1;
    if (nq) act = filtered.length ? 0 : -1;
    paint();
  }
  function show(q) {
    if (!isOpen) {
      if (opts.refill) {
        const v = sel.value;
        opts.refill();
        sel.value = v;
      } // يحدّث الخيارات (مثلاً مريض أُضيف للتو)
      isOpen = true;
      wrap.classList.add("open");
      input.setAttribute("aria-expanded", "true");
    }
    render(q);
  }
  function hide() {
    isOpen = false;
    wrap.classList.remove("open");
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    sync();
  }
  function pick(v) {
    sel.value = v;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    hide();
  }

  input.addEventListener("focus", () => {
    input.select();
    show("");
  });
  input.addEventListener("click", () => {
    if (!isOpen) show("");
  });
  input.addEventListener("input", () => show(input.value));
  input.addEventListener("blur", hide);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) show("");
      else if (filtered.length) {
        act = (act + 1) % filtered.length;
        paint();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) show("");
      else if (filtered.length) {
        act = (act - 1 + filtered.length) % filtered.length;
        paint();
      }
    } else if (e.key === "Enter") {
      if (isOpen) {
        e.preventDefault();
        if (act >= 0 && filtered[act]) pick(filtered[act].value);
      }
    } else if (e.key === "Escape") {
      if (isOpen) {
        e.stopPropagation();
        hide();
      }
    } else if (e.key === "Tab") hide();
  });
  list.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const li = e.target.closest("li[data-v]");
    if (li) pick(li.dataset.v);
  });
  list.addEventListener("mousemove", (e) => {
    const li = e.target.closest("li[data-v]");
    if (li) {
      act = [...list.children].indexOf(li);
      paint();
    }
  });
  clear.addEventListener("mousedown", (e) => {
    e.preventDefault();
    pick("");
    input.focus();
  });

  sync();
  sel._comboInput = input;
  return (sel._combo = { input, sync });
}
// خيارات المريض: الاسم — الجوال (للتمييز بين المتشابهين)
function fillPatients(sel, placeholder) {
  let html = placeholder ? `<option value="">${esc(placeholder)}</option>` : "";
  DB.get("patients").forEach(
    (p) =>
      (html += `<option value="${esc(p.id)}">${esc(p.name)}${p.mobile ? " — " + esc(p.mobile) : ""}</option>`),
  );
  sel.innerHTML = html;
}

/* ---------- حذف مع "تراجع" بدل confirm ---------- */
let lastUndo = null;
function deleteWithUndo(o) {
  // o: { btn, table, id, render, tbody, msg }
  const rec = DB.find(o.table, o.id);
  if (!rec) return;
  removeRow(o.btn, () => {
    DB.remove(o.table, o.id);
    o.render();
    const undo = () => {
      lastUndo = null;
      if (DB.find(o.table, o.id))
        return toast("تعذّر التراجع: الرقم استُخدم لسجل جديد", "err");
      DB.insert(o.table, rec);
      DB.set(
        o.table,
        DB.get(o.table).sort((a, b) => a.id - b.id),
      );
      if (o.view) o.view.focusId(o.id);
      o.render();
      if (o.tbody) flashRow(o.tbody, o.id);
      toast("تمت الاستعادة", "ok");
    };
    lastUndo = undo;
    toast(o.msg || "تم الحذف", "ok", {
      action: "تراجع",
      onAction: undo,
      ms: 6000,
    });
  });
}
// Ctrl+Z يتراجع عن آخر حذف (خارج حقول الإدخال)
document.addEventListener("keydown", (e) => {
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "z" &&
    lastUndo &&
    !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
  ) {
    e.preventDefault();
    lastUndo();
  }
});

/* ---------- مؤثرات مشتركة ---------- */
// تأثير الموجة (Ripple) على كل الأزرار
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest && e.target.closest(".btn");
  if (!b || b.disabled) return;
  const r = b.getBoundingClientRect(),
    d = Math.max(r.width, r.height);
  const s = document.createElement("span");
  s.className = "ripple";
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.appendChild(s);
  setTimeout(() => s.remove(), 650);
});

// حالة "جاري الحفظ" ثم علامة ✓ على زر الحفظ
function busyBtn(btn, fn) {
  if (!btn) return fn();
  btn.classList.add("busy");
  setTimeout(() => {
    btn.classList.remove("busy");
    const ok = fn();
    if (ok !== false) {
      btn.classList.add("done");
      setTimeout(() => btn.classList.remove("done"), 1000);
    }
  }, 350);
}

// تمييز الحقل الخطأ (اهتزاز + حد أحمر)
function markInvalid(el) {
  if (!el) return;
  const t = el._comboInput || el; // الـ Combobox يخفي الـ select الأصلي
  t.classList.remove("invalid");
  void t.offsetWidth;
  t.classList.add("invalid");
  t.focus();
  ["input", "change"].forEach((ev) =>
    t.addEventListener(ev, () => t.classList.remove("invalid"), { once: true }),
  );
  el.addEventListener("change", () => t.classList.remove("invalid"), {
    once: true,
  });
}

// وميض أخضر للصف الجديد داخل tbody (يبحث عن الزر الحامل لرقم السجل)
function flashRow(tbody, id) {
  const btn = tbody.querySelector(
    `[data-edit="${id}"],[data-del="${id}"],[data-ok="${id}"]`,
  );
  const tr = btn && btn.closest("tr");
  if (tr) {
    tr.classList.add("new");
    setTimeout(() => tr.classList.remove("new"), 1500);
  }
}

// انزلاق الصف للخارج ثم تنفيذ الحذف
function removeRow(btn, done) {
  const tr = btn && btn.closest("tr");
  if (!tr) return done();
  tr.classList.add("removing");
  setTimeout(done, 210);
}

// عدّاد متحرك للأرقام
function tween(from, to, ms, onUpdate) {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches)
    return onUpdate(to);
  const t0 = performance.now();
  (function step(t) {
    const p = Math.min(1, (t - t0) / ms),
      e = 1 - Math.pow(1 - p, 3);
    onUpdate(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}
const _tw = new WeakMap();
function tweenInput(el, to) {
  // يحرك قيمة input حتى الرقم الجديد
  const from = Number(el.value) || 0,
    id = (_tw.get(el) || 0) + 1;
  _tw.set(el, id);
  if (from === to) {
    el.value = to;
    return;
  }
  tween(from, to, 350, (v) => {
    if (_tw.get(el) === id) el.value = Math.round(v * 100) / 100;
  });
}

function fillSelect(sel, table, opts) {
  opts = opts || {};
  const label = opts.label || "name";
  let html = opts.placeholder
    ? `<option value="">${esc(opts.placeholder)}</option>`
    : "";
  DB.get(table)
    .filter((r) => !opts.activeOnly || r.active !== false)
    .forEach(
      (r) => (html += `<option value="${esc(r.id)}">${esc(r[label])}</option>`),
    );
  sel.innerHTML = html;
}

// الطبيب مع تخصصه: «د. أحمد — باطنية» (الاستقبال يحدد الطبيب المناسب حسب التخصص)
const specName = (d) => (d && d.specialty ? nameOf("specialties", d.specialty) : "");
const doctorLabel = (d) =>
  d ? d.name + (specName(d) ? " — " + specName(d) : "") : "";
// opts: { placeholder, activeOnly, specialty (رقم التخصص لتصفية الأطباء) }
function fillDoctors(sel, opts) {
  opts = opts || {};
  let html = opts.placeholder
    ? `<option value="">${esc(opts.placeholder)}</option>`
    : "";
  DB.get("doctors")
    .filter(
      (d) =>
        (!opts.activeOnly || d.active !== false) &&
        (!opts.specialty || String(d.specialty) === String(opts.specialty)),
    )
    .forEach(
      (d) => (html += `<option value="${esc(d.id)}">${esc(doctorLabel(d))}</option>`),
    );
  sel.innerHTML = html;
}

/* ---------- تسجيل الدخول / الخروج + الصلاحيات ---------- */
// الجلسة تحفظ رقم المستخدم فقط؛ الدور يُقرأ من قاعدة البيانات في كل تحميل صفحة
// (فتعديل المدير لدور مستخدم أو تعطيل حسابه يسري فوراً)
function currentUser() {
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
  const u = DB.get("users").find((x) => x.name === name && x.password === pass);
  if (!u) return { ok: false, reason: "bad" };
  if (u.active === false) return { ok: false, reason: "inactive" };
  sessionStorage.setItem("clinic_user", JSON.stringify({ id: u.id }));
  return { ok: true };
}
function logout() {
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
function scopedPatients() {
  const d = ownDoctor();
  if (d == null) return DB.get("patients");
  const ids = new Set(
    DB.get("appointments")
      .filter((a) => String(a.doctor) === d)
      .map((a) => String(a.patient)),
  );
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

/* ---------- الإشعارات الداخلية (لكل دور أو لمستخدم بعينه) ---------- */
const doctorUserIds = (did) =>
  DB.get("users")
    .filter((u) => u.role === "doctor" && String(u.doctorId) === String(did))
    .map((u) => u.id);
// o: { to:'doctor'|'pharmacist'|..., user:رقم مستخدم (اختياري)، type, text, link }
function notify(o) {
  const all = DB.get("notifs");
  const id = (all.length ? Math.max(...all.map((x) => Number(x.id))) : 0) + 1;
  all.push({
    id,
    date: new Date().toISOString(),
    readBy: [],
    to: o.to || "",
    user: o.user || null,
    type: o.type || "info",
    text: o.text,
    link: o.link || "",
  });
  DB.set("notifs", all.slice(-200));
}
function notifyDoctor(doctorId, o) {
  doctorUserIds(doctorId).forEach((uid) =>
    notify(Object.assign({}, o, { user: uid, to: "" })),
  );
}
function myNotifs() {
  const u = me();
  if (!u) return [];
  return DB.get("notifs")
    .filter((n) => (n.user ? String(n.user) === String(u.id) : n.to === u.role))
    .reverse();
}
const isUnread = (n) => !(n.readBy || []).includes(me().id);
function markNotifRead(ids) {
  const u = me(),
    set = new Set(ids.map(String));
  DB.set(
    "notifs",
    DB.get("notifs").map((n) =>
      set.has(String(n.id)) && !(n.readBy || []).includes(u.id)
        ? Object.assign({}, n, { readBy: (n.readBy || []).concat(u.id) })
        : n,
    ),
  );
}
const NOTIF_ICON = {
  rx: "pill",
  lab: "flask",
  result: "flask",
  stock: "package",
  invoice: "receipt",
  arrive: "user",
  info: "info",
};
function timeAgo(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "الآن";
  if (m < 60) return "منذ " + m + " د";
  const h = Math.round(m / 60);
  if (h < 24) return "منذ " + h + " س";
  return new Date(iso).toLocaleDateString("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "short",
  });
}
let _lastNotifId = null;
function initBell() {
  const btn = $("bellBtn"),
    panel = $("notifPanel");
  if (!btn) return;
  const paint = () => {
    const list = myNotifs(),
      un = list.filter(isUnread);
    const n = $("bellN");
    n.hidden = !un.length;
    n.textContent = un.length > 9 ? "9+" : un.length;
    btn.classList.toggle("has-new", un.length > 0);
    if (!panel.hidden) {
      panel.innerHTML =
        `<div class="np-head"><strong>الإشعارات</strong>${un.length ? '<button type="button" class="np-all">تعليم الكل كمقروء</button>' : ""}</div>` +
        (list.length
          ? `<div class="np-list">${list
              .slice(0, 20)
              .map(
                (x) =>
                  `<button type="button" class="np-item${isUnread(x) ? " un" : ""}" data-id="${x.id}" data-link="${esc(x.link)}"><span class="np-ic">${icon(NOTIF_ICON[x.type] || "info")}</span><span class="np-tx">${esc(x.text)}<small>${timeAgo(x.date)}</small></span></button>`,
              )
              .join("")}</div>`
          : '<div class="np-empty">لا توجد إشعارات</div>');
    }
    return list;
  };
  const tick = (first) => {
    const list = paint(),
      top = list.length ? Number(list[0].id) : 0;
    if (
      !first &&
      _lastNotifId != null &&
      top > _lastNotifId &&
      isUnread(list[0])
    )
      toast(list[0].text, "info", { ms: 4000 });
    _lastNotifId = top;
  };
  btn.onclick = (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    paint();
  };
  panel.onclick = (e) => {
    e.stopPropagation();
    if (e.target.closest(".np-all")) {
      markNotifRead(myNotifs().map((x) => x.id));
      return paint();
    }
    const it = e.target.closest(".np-item");
    if (!it) return;
    markNotifRead([it.dataset.id]);
    paint();
    const link = it.dataset.link;
    if (link && link !== location.pathname.split("/").pop() + location.search)
      location.href = link;
  };
  document.addEventListener("click", () => {
    panel.hidden = true;
  });
  addEventListener("storage", () => tick(false));
  setInterval(() => tick(false), 4000);
  tick(true);
}

/* ---------- التخطيط (الشريط العلوي + القائمة الجانبية) ---------- */
const MENU = [
  { href: "dashboard.html", icon: "home", text: "الرئيسية" },
  { href: "myday.html", icon: "clipboard", text: "يومي" },
  { href: "tasks.html", icon: "list", text: "مهامي وملاحظاتي" },
  { href: "templates.html", icon: "file-text", text: "قوالب الكشف" },
  { href: "patients.html", icon: "users", text: "المرضى" },
  { href: "appointments.html", icon: "calendar", text: "المواعيد" },
  { href: "queue.html", icon: "clock", text: "شاشة الطابور" },
  { href: "invoice.html", icon: "receipt", text: "الفواتير" },
  { href: "reports.html", icon: "activity", text: "التقارير" },
  { href: "rx.html", icon: "pill", text: "الوصفات" },
  { href: "medicines.html", icon: "package", text: "المخزون الدوائي" },
  { href: "lab.html", icon: "flask", text: "طلبات المختبر" },
  { href: "labtests.html", icon: "list", text: "كتالوج الفحوصات" },
  { sep: true },
  { href: "supplies.html", icon: "box", text: "اللوازم" },
  { href: "purchases.html", icon: "cart", text: "المشتريات" },
  { href: "suppliers.html", icon: "truck", text: "الموردون" },
  { sep: true },
  { href: "doctors.html", icon: "stethoscope", text: "الأطباء" },
  { href: "clinics.html", icon: "building", text: "العيادات" },
  { href: "services.html", icon: "wrench", text: "الخدمات" },
  { href: "specialties.html", icon: "graduation", text: "التخصصات" },
  { href: "nationalities.html", icon: "flag", text: "الجنسيات" },
  { href: "users.html", icon: "user", text: "المستخدمين" },
];

function buildLayout(active, title) {
  const user = me();
  if (!user) halt("login.html");
  const need = PAGE_PERM[active];
  if (need && !can(need))
    halt("denied.html?from=" + encodeURIComponent(active));
  const main = $("content");
  // القائمة حسب صلاحيات الدور، مع تنظيف الفواصل الزائدة
  let items = MENU.filter((m) => m.sep || can(PAGE_PERM[m.href]));
  items = items.filter(
    (m, i, a) =>
      !m.sep || (i > 0 && !a[i - 1].sep && a.slice(i + 1).some((x) => !x.sep)),
  );
  const links = items
    .map((m) =>
      m.sep
        ? '<div class="sep"></div>'
        : `<a href="${m.href}" class="${m.href === active ? "active" : ""}"><span>${icon(m.icon)}</span><span>${m.text}</span>${m.soon ? '<em class="soon">قريباً</em>' : ""}</a>`,
    )
    .join("");
  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <header class="topbar">
      <div class="brand"><button id="menuToggle" aria-label="القائمة">${icon("menu", 22)}</button><span class="logo">${icon("heart-pulse", 22)}</span> نظام العيادات الطبية الإلكترونية</div>
      <div class="user"><span class="bell-wrap"><button class="icon-btn" id="bellBtn" aria-label="الإشعارات"><span class="ico">${icon("bell")}</span><b class="bell-n" id="bellN" hidden></b></button><div class="notif-panel" id="notifPanel" hidden></div></span><button class="icon-btn lang-btn" id="langBtn" aria-label="Language / اللغة">${icon("globe")}<span>${LANG === "en" ? "عربي" : "EN"}</span></button><button class="icon-btn" id="themeBtn" aria-label="تبديل الثيم"><span class="ico"></span></button><span class="uname">${icon("user")} ${esc(user.fullName)} <span class="role-badge r-${user.role}">${ROLES[user.role].label}</span></span><button class="link" id="logoutBtn">${icon("log-out")} خروج</button></div>
    </header>
    <aside class="sidebar" id="sidebar">${links}</aside>
    <div class="backdrop" id="backdrop"></div>
    <div class="main-wrap" id="mainWrap"><h2 class="page-title">${esc(title)}</h2></div>`;
  while (wrap.firstChild)
    document.body.insertBefore(
      wrap.firstChild,
      main.parentNode === document.body ? main : null,
    );
  $("mainWrap").appendChild(main);
  $("logoutBtn").onclick = logout;
  const setMenu = (open) => {
    $("sidebar").classList.toggle("open", open);
    $("backdrop").classList.toggle("show", open);
  };
  $("menuToggle").onclick = () =>
    setMenu(!$("sidebar").classList.contains("open"));
  $("backdrop").onclick = () => setMenu(false);
  $("langBtn").onclick = toggleLang;
  $("themeBtn").onclick = () =>
    applyTheme(getTheme() === "dark" ? "light" : "dark");
  applyTheme(getTheme());
  hydrateIcons();
  initBell();
}

/* ---------- النوافذ المنبثقة ---------- */
function openModal(id) {
  const m = $(id);
  m.classList.add("open");
  setTimeout(() => {
    const f = m.querySelector("input:not([type=checkbox]),select");
    if (f) f.focus();
  }, 60);
}
function closeModal(id) {
  $(id).classList.remove("open");
}
// إغلاق بـ Esc وبالضغط على الخلفية
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape")
    document
      .querySelectorAll(".modal.open")
      .forEach((m) => m.classList.remove("open"));
});
document.addEventListener("mousedown", (e) => {
  if (e.target.classList && e.target.classList.contains("modal"))
    e.target.classList.remove("open");
});

/* ---------- صفحات جاهزة: غير مصرّح / قريباً ---------- */
function stateBlock(ic, title, hint, extra) {
  return `<div class="card"><div class="empty-state">
    <div class="es-art"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="r1" cx="60" cy="60" r="52"/><circle class="r2" cx="60" cy="60" r="38"/></svg>${icon(ic)}</div>
    <div class="es-title">${esc(title)}</div><div class="es-hint">${esc(hint)}</div>${extra || ""}</div></div>`;
}
function showDenied() {
  const u = me(),
    from = new URLSearchParams(location.search).get("from");
  $("content").innerHTML = stateBlock(
    "lock",
    "ليس لديك صلاحية لفتح هذه الصفحة",
    "دورك الحالي: " + ROLES[u.role].label + (from ? " — الصفحة: " + from : ""),
    `<a class="btn btn-primary" href="${homeFor(u.role)}">العودة إلى الرئيسية</a>`,
  );
}
function comingSoon(ic, title, hint) {
  $("content").innerHTML = stateBlock(
    ic,
    title,
    hint,
    `<a class="btn btn-gray btn-sm" href="${homeFor(me().role)}">الرئيسية</a>`,
  );
}

/* ---------- صفحة CRUD عامة (عيادات، أطباء، خدمات ...) ---------- */
// خيارات إضافية للحقول/الإعدادات:
//   field.showIf {key,value} إظهار الحقل بشرط   |  field.render(v,row) عرض مخصص في الجدول  |  field.valueType:'string' لقوائم قيمها نصية
//   cfg.validate(obj,editingId) → {msg,key}|null  |  cfg.canDelete(rec) → نص السبب|falsy
//   cfg.rowActions(rec) → HTML أزرار إضافية  |  cfg.onAction(act,id)
function initCrud(cfg) {
  const root = $("content");
  // cfg.writePerm: صلاحية التعديل. من لا يملكها يرى الجدول فقط (بدون إضافة/تعديل/حذف/إجراءات)
  const CW = !cfg.writePerm || can(cfg.writePerm);
  root.innerHTML = `
    <div class="toolbar">
      ${CW ? `<button class="btn btn-primary" id="addBtn">${icon("plus")} إضافة ${esc(cfg.single)}</button>` : ""}
      <input class="form-control search" id="q" placeholder="بحث...">
    </div>
    <div class="card table-wrap"><table class="grid"><thead></thead><tbody></tbody></table></div>
    <div class="modal" id="modal"><div class="modal-box">
      <div class="modal-head"><h3 id="mTitle"></h3><button class="x" type="button" id="mClose" aria-label="إغلاق">${icon("x", 18)}</button></div>
      <form id="form"><div class="form-grid" id="fields"></div>
        <div class="msg err" id="formMsg"></div>
        <div class="modal-foot">
          <button class="btn btn-success" type="submit">حفظ البيانات</button>
          <button class="btn btn-danger" type="button" id="mCancel">إغلاق</button>
        </div>
      </form></div></div>`;

  let editingId = null;
  const fields = cfg.fields;

  // اختيارات الحقول من نوع select
  const optionsOf = (f) =>
    f.options || DB.get(f.from).map((r) => ({ value: r.id, label: r.name }));

  $("fields").innerHTML = fields
    .map((f) => {
      let input;
      if (f.type === "checkbox")
        input = `<input type="checkbox" id="f_${f.key}"> `;
      else if (f.type === "select")
        input = `<select class="form-control" id="f_${f.key}"><option value="">-- اختر --</option>${optionsOf(
          f,
        )
          .map(
            (o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`,
          )
          .join("")}</select>`;
      else
        input = `<input class="form-control" id="f_${f.key}" type="${f.type || "text"}" placeholder="${esc(f.label)}">`;
      return `<div class="form-group" id="g_${f.key}"><label>${esc(f.label)}</label>${input}</div>`;
    })
    .join("");
  const applyShowIf = () =>
    fields.forEach((f) => {
      if (f.showIf)
        $("g_" + f.key).hidden =
          $("f_" + f.showIf.key).value !== f.showIf.value;
    });
  fields.forEach((f) => {
    if (f.showIf)
      $("f_" + f.showIf.key).addEventListener("change", applyShowIf);
  });

  // رأس الجدول يُبنى مرة واحدة ليبقى قابلاً للترتيب
  const cols = fields.filter((f) => f.table !== false);
  document.querySelector("thead").innerHTML =
    `<tr><th>الرقم</th>${cols.map((f) => `<th>${esc(f.label)}</th>`).join("")}${CW ? "<th>إجراءات</th>" : ""}</tr>`;
  const getter = (f) => (r) => {
    const v = r[f.key];
    if (f.type === "checkbox") return !!v;
    if (f.type === "number") return Number(v || 0);
    if (f.type === "select") {
      const o = optionsOf(f).find((o) => String(o.value) === String(v));
      return o ? o.label : "";
    }
    return v == null ? "" : String(v);
  };
  const tv = tableView({
    table: document.querySelector("table.grid"),
    onChange: () => render(),
    keys: ["id", ...cols.map((f) => f.key), ...(CW ? [null] : [])],
    get: Object.assign(
      { id: (r) => Number(r.id) },
      ...cols.map((f) => ({ [f.key]: getter(f) })),
    ),
  });
  $("q").oninput = () => {
    tv.resetPage();
    render();
  };
  if (CW) $("addBtn").onclick = () => openForm(null);
  $("mClose").onclick = $("mCancel").onclick = () => closeModal("modal");

  function cellValue(f, row) {
    const v = row[f.key];
    if (f.render) return f.render(v, row);
    if (f.type === "checkbox")
      return v
        ? '<span class="badge green">مفعلة</span>'
        : '<span class="badge red">غير مفعلة</span>';
    if (f.type === "select") {
      const o = optionsOf(f).find((o) => String(o.value) === String(v));
      return esc(o ? o.label : "");
    }
    return esc(v);
  }

  function render() {
    const q = $("q").value.trim().toLowerCase();
    const all = DB.get(cfg.table).filter(
      (r) =>
        !q ||
        fields.some(
          (f) =>
            f.type !== "password" &&
            norm(r[f.key] == null ? "" : r[f.key]).includes(norm(q)),
        ),
    );
    const rows = tv.process(all);
    document.querySelector("tbody").innerHTML = rows.length
      ? rows
          .map(
            (r) =>
              `<tr><td>${esc(r.id)}</td>${cols.map((f) => `<td>${cellValue(f, r)}</td>`).join("")}
       ${CW ? `<td>${cfg.rowActions ? cfg.rowActions(r) : ""}<button class="btn btn-warn btn-sm" data-edit="${r.id}">تعديل</button>
           <button class="btn btn-danger btn-sm" data-del="${r.id}">حذف</button></td>` : ""}</tr>`,
          )
          .join("")
      : emptyRow(
          cols.length + (CW ? 2 : 1),
          cfg.icon || "building",
          q ? "لا نتائج مطابقة" : "لا توجد بيانات بعد",
          q ? "جرّب كلمة بحث أخرى" : "",
          q || !CW ? "" : "إضافة " + cfg.single,
          "addBtn",
        );
  }

  document.querySelector("tbody").onclick = (e) => {
    if (!CW) return;
    const b = e.target.closest("button");
    if (!b) return;
    const ed = b.dataset.edit,
      del = b.dataset.del;
    if (b.dataset.act && cfg.onAction)
      return cfg.onAction(b.dataset.act, b.dataset.id);
    if (ed) openForm(ed);
    if (del) {
      const why = cfg.canDelete && cfg.canDelete(DB.find(cfg.table, del));
      if (why) return toast(why, "err");
      deleteWithUndo({
        btn: b,
        table: cfg.table,
        id: del,
        render,
        view: tv,
        tbody: document.querySelector("tbody"),
      });
    }
  };

  function openForm(id, preset) {
    if (!CW) return;
    editingId = id;
    $("mTitle").textContent = id
      ? "تعديل " + cfg.single
      : cfg.newTitle || cfg.single + " جديدة";
    $("formMsg").textContent = "";
    const rec = id ? DB.find(cfg.table, id) : preset || {};
    fields.forEach((f) => {
      const el = $("f_" + f.key);
      if (f.type === "checkbox")
        el.checked = id || rec[f.key] !== undefined ? !!rec[f.key] : true;
      else el.value = rec[f.key] == null ? "" : rec[f.key];
    });
    applyShowIf();
    openModal("modal");
  }

  $("form").onsubmit = (e) => {
    e.preventDefault();
    if (!CW) return;
    const obj = {};
    for (const f of fields) {
      const el = $("f_" + f.key);
      if (f.showIf && $("g_" + f.key).hidden) {
        obj[f.key] = "";
        continue;
      } // حقل مخفي بالشرط
      let v =
        f.type === "checkbox"
          ? el.checked
          : f.type === "password"
            ? el.value
            : el.value.trim();
      if (f.required && v === "") {
        $("formMsg").textContent = "أدخل " + f.label;
        markInvalid(el);
        return;
      }
      if (f.type === "number") v = Number(v || 0);
      if (f.type === "select" && v !== "" && f.valueType !== "string")
        v = Number(v);
      obj[f.key] = v;
    }
    if (cfg.validate) {
      const bad = cfg.validate(obj, editingId);
      if (bad) {
        $("formMsg").textContent = bad.msg;
        markInvalid($("f_" + bad.key));
        return;
      }
    }
    busyBtn(e.submitter, () => {
      let id = editingId;
      if (editingId) DB.update(cfg.table, editingId, obj);
      else id = DB.insert(cfg.table, obj).id;
      tv.focusId(id);
      closeModal("modal");
      render();
      flashRow(document.querySelector("tbody"), id);
      toast("تم الحفظ", "ok");
    });
  };

  hydrateIcons(root);
  render();
  return { openForm, render };
}

hydrateIcons(); // الأيقونات الثابتة في ملفات HTML
