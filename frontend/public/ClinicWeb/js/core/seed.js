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

  // Catalog/inventory tables stay empty: real data comes from the admin panel (or the backend).
  ["suppliers", "supplies", "medicines", "labtests", "services", "clinics", "specialties", "nationalities", "doctors"].forEach((t) => ensure(t));
}

function seed() {
  if (localStorage.getItem("clinic_seeded")) return migrate();
  DB.set(
    "users",
    DEMO_USERS.map((u, i) => Object.assign({ id: i + 1, active: true }, u)),
  );
  DB.set("clinics", []);
  DB.set("specialties", []);
  DB.set("nationalities", []);
  DB.set("doctors", []);
  DB.set("services", []);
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
