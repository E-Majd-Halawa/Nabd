"use strict";
/* app/seed.js – البيانات الأولية (seed) (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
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
// In server mode PostgreSQL is the source of truth: never seed localStorage
// catalog/patient/appointment demo rows that would shadow backend records.
if (typeof NabdAPI === "undefined" || (!NabdAPI.isServer() && !window._nabdServerDown)) seed();
