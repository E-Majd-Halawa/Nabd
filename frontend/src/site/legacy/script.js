/* السلوك الحي لموقع نبض (منقول من script.js الأصلي).
   يُحمَّل من App.jsx بعد رسم مكوّنات React مرة واحدة. الخطوة التالية في الترحيل:
   استبدال كل دالة render*() بمكوّن React (انظر MIGRATION.md). */
const onReady = (f) => (document.readyState === "complete" ? f() : addEventListener("load", f));
const root = document.documentElement;
let lang = "ar",
  theme = "light";

try {
  lang = localStorage.getItem("nabd_lang") || "ar";
  theme = localStorage.getItem("nabd_theme") || "light";
} catch (e) {}

/* ---------- i18n Dictionary ---------- */
const dict = {
  nav_services: ["الخدمات", "Services"],
  nav_gallery: ["المعرض", "Gallery"],
  nav_about: ["من نحن", "About"],
  nav_journey: ["رحلة المريض", "Journey"],
  nav_doctors: ["الأطباء", "Doctors"],
  nav_faq: ["الأسئلة", "FAQ"],
  cta_book: ["احجز موعدك", "Book Now"],
  cta_staff_login: ["دخول الموظفين", "Staff login"],
  hero_eyebrow: [
    "عيادة نبض — رعاية طبية متكاملة",
    "Nabd Clinic — Complete Healthcare",
  ],
  hero_title_pre: ["نهتم بـ", "We care about"],
  hero_title_post: [" كأنها قصتنا الخاصة", " like it is our own story"],
  hero_lead: [
    "فريق طبي متعدد التخصصات، تشخيص دقيق، ومتابعة رقمية مستمرة — كل ذلك في مكان واحد يضع راحتك أولًا.",
    "A multi-specialty medical team, precise diagnosis, and continuous digital follow-up — all in one place that puts you first.",
  ],
  hero_cta1: ["احجز استشارتك الآن", "Book Your Consultation"],
  hero_cta2: ["تعرّف على خدماتنا", "Explore Our Services"],
  stat1: ["معلومات العيادة تُحدّث قبل الإطلاق (محتوى تجريبي)", "Clinic information is updated before launch (demo content)"],
  stat2: ["طبيب مختص", "Specialist doctors"],
  stat3: ["رضا المرضى: بيانات غير منشورة بعد (محتوى تجريبي)", "Patient satisfaction: data not published yet (demo content)"],
  vitals_title: ["نبضك الآن", "Your pulse now"],
  vitals_live: ["مباشر", "Live"],
  v1: ["نبض/د", "bpm"],
  v2: ["أكسجين", "oxygen"],
  v3: ["حرارة", "temp"],
  services_eyebrow: ["خدماتنا", "Our Services"],
  services_title: ["رعاية شاملة تحت سقف واحد", "Complete care under one roof"],
  services_desc: [
    "اضغط على أي خدمة لمعرفة التفاصيل الكاملة.",
    "Click any service to see full details.",
  ],
  gallery_eyebrow: ["لمحة من الداخل", "A Look Inside"],
  gallery_title: [
    "تعرّف على مكانك قبل ما توصل",
    "See your place before you arrive",
  ],
  gallery_desc: [
    "جولة سريعة داخل عيادة نبض.",
    "A quick tour inside Nabd Clinic.",
  ],
  cert_eyebrow: ["شهاداتنا", "Certifications"],
  cert_title: ["الشهادات والاعتمادات", "Certifications & Accreditations"],
  journey_eyebrow: ["رحلة المريض", "Patient Journey"],
  journey_title: [
    "من أول اتصال حتى آخر متابعة",
    "From first contact to last follow-up",
  ],
  about_eyebrow: ["من نحن", "About Us"],
  about_title: ["", ""],
  about_p1: ["", ""],
  gauge_label: ["رضا المرضى: بيانات غير منشورة بعد (محتوى تجريبي)", "Patient satisfaction: data not published yet (demo content)"],
  why_eyebrow: ["لماذا نبض؟", "Why Nabd?"],
  why_title: [
    "تجربة طبية مختلفة، بمعايير عالمية",
    "A different medical experience, global standards",
  ],
  why_desc: [
    "مرّر المؤشر فوق البطاقات المجاورة لتكتشف المزيد من مميزاتنا.",
    "Hover over the cards to discover more of our features.",
  ],
  doctors_eyebrow: ["فريقنا", "Our Team"],
  doctors_title: [
    "عقول تصغي قبل أن تصف",
    "Minds that listen before they prescribe",
  ],
  testi_eyebrow: ["آراء المرضى", "Patient Reviews"],
  testi_title: ["ماذا يقول المرضى", "What our patients say"],
  faq_eyebrow: ["الأسئلة الشائعة", "FAQ"],
  faq_title: ["كل ما تحتاج معرفته", "Everything you need to know"],
  emg_title: ["حالة طارئة؟", "Emergency?"],
  emg_desc: [
    "في حالة طارئة اتصل برقم الطوارئ المحلي أو توجّه لأقرب مستشفى.",
    "In an emergency, call your local emergency number or go to the nearest hospital.",
  ],
  emg_btn: ["", ""],
  map_eyebrow: ["موقعنا", "Location"],
  map_title: ["تعال زورنا", "Come visit us"],
  map_info_title: ["عيادة نبض", "Nabd Clinic"],
  map_addr: ["", ""],
  map_hours: ["", ""],
  map_phone: ["", ""],
  map_directions: ["فتح في خرائط جوجل ↗", "Open in Google Maps ↗"],
  appt_eyebrow: ["احجز موعدك", "Book Appointment"],
  appt_title: [
    "خطوة واحدة تفصلك عن الاستشارة",
    "One step away from your consultation",
  ],
  appt_desc: [
    "املأ النموذج وسيتواصل معك فريقنا خلال ساعات العمل لتأكيد موعدك.",
    "Fill the form and our team will confirm your appointment during working hours.",
  ],
  trust_rating: ["تقييمات المرضى تُنشر بعد توثيقها (محتوى تجريبي)", "Patient ratings published once verified (demo content)"],
  trust_ins: ["اسأل الاستقبال عن التأمين الصحي", "Ask reception about health insurance"],
  wa_label: ["واتساب", "WhatsApp"],
  perk1: ["⏱️ تأكيد الموعد خلال 24 ساعة", "⏱️ Confirmed within 24 hours"],
  perk2: [
    "🔔 تذكير تلقائي قبل الموعد",
    "🔔 Automatic reminder before your visit",
  ],
  perk3: [
    "🔒 بياناتك محفوظة وسرّية بالكامل",
    "🔒 Your data is fully private & secure",
  ],
  lbl_name: ["الاسم الكامل", "Full name"],
  lbl_phone: ["رقم الهاتف", "Phone number"],
  lbl_dept: ["القسم الطبي", "Department"],
  lbl_date: ["التاريخ المفضل", "Preferred date"],
  lbl_notes: ["ملاحظات (اختياري)", "Notes (optional)"],
  btn_confirm: ["تأكيد طلب الحجز", "Confirm Booking"],
  btn_login: ["تسجيل الدخول", "Log in"],
  login_title: ["تسجيل الدخول", "Log in"],
  login_sub: ["ادخل إلى حسابك لمتابعة مواعيدك وتقاريرك.", "Sign in to track appointments and reports."],
  login_email: ["البريد الإلكتروني", "Email"],
  login_pass: ["كلمة المرور", "Password"],
  login_submit: ["دخول", "Sign in"],
  login_no_account: ["ليس لديك حساب؟", "No account?"],
  login_signup: ["إنشاء حساب", "Create account"],
  login_ok: ["تم تسجيل الدخول بنجاح (تجريبي).", "Signed in successfully (demo)."],

  toast_msg: [
    "✅ تم حجزك بنجاح. احتفظ برمز الحجز وأحضره عند وصولك إلى العيادة: ستكمل بقية بيانات التسجيل ثم تدفع رسوم الكشف.",
    "✅ Your booking is confirmed. Keep your booking code and bring it to the clinic: you will complete your registration, then pay the consultation fee.",
  ],
  foot_about: [
    "مركز طبي متعدد التخصصات يضع راحة المريض وسلامته في صميم كل خدمة نقدّمها.",
    "A multi-specialty medical center that puts patient comfort and safety at the heart of everything we do.",
  ],
  foot_cta_t: ["صحتك تستحق عناية أفضل", "Your health deserves better care"],
  foot_cta_p: ["احجز استشارتك اليوم وابدأ رحلتك مع فريق نبض.", "Book your consultation today and start your journey with the Nabd team."],
  foot_links: ["روابط سريعة", "Quick Links"],
  foot_contact: ["تواصل معنا", "Contact Us"],
  foot_hours: ["ساعات العمل", "Working Hours"],
  hours1: ["", ""],
  hours2: ["", ""],
  foot_rights: [
    "© 2026 عيادة نبض — جميع الحقوق محفوظة",
    "© 2026 Nabd Clinic — All rights reserved",
  ],
  set_colors: ["اللون الرئيسي", "Main Color"],
  set_bullets: ["إظهار النقاط الزخرفية", "Show Decorative Bullets"],
  set_show: ["إظهار", "Show"],
  set_hide: ["إخفاء", "Hide"],
  set_reset: ["إعادة الضبط", "Reset"],
  lbl_doctor: ["الطبيب المفضل (اختياري)", "Preferred doctor (optional)"],
  lbl_time: ["الفترة المفضلة", "Preferred time"],
  time_morning: ["☀️ صباحًا", "☀️ Morning"],
  time_evening: ["🌙 مساءً", "🌙 Evening"],
  share_btn: ["مشاركة الصفحة", "Share this page"],
  share_copied: ["✅ تم نسخ الرابط", "✅ Link copied"],
  mini_cta_text: ["احجز موعدك بدقيقة واحدة", "Book your visit in a minute"],
};

function t(k) {
  return dict[k] ? dict[k][lang === "ar" ? 0 : 1] : k;
}

const words = {
  ar: ["صحتك", "قلبك", "أسنانك", "عائلتك"],
  en: ["your health", "your heart", "your teeth", "your family"],
};

const servicePalette = [
  "#4E9BD9-#2A6CA8",
  "#FF7A59-#D95C3D",
  "#3AB795-#177A5F",
  "#8E6FE0-#5A3FAE",
  "#EF6259-#C23B32",
  "#F5A623-#C77E10",
  "#E91E63-#B0134B",
  "#00B4D8-#0077A6",
];

const services = [
  {
    ico: "❤️",
    cls: "b1",
    c: "#0F8A78",
    t: ["القلب والأوعية الدموية", "Cardiology"],
    d: [
      "تشخيص وعلاج شامل لأمراض القلب مع متابعة رقمية للحالة.",
      "Full diagnosis & treatment of heart conditions with digital monitoring.",
    ],
    full: [
      "نقدّم تخطيط قلب، إيكو، وقسطرة تشخيصية بأحدث الأجهزة، مع خطة متابعة سنوية لكل مريض.",
      "We offer ECG, echocardiography and diagnostic catheterization with the latest equipment, plus a yearly follow-up plan for every patient.",
    ],
    feats: [
      ["فحص شامل بالموجات فوق الصوتية", "Full ultrasound checkup"],
      ["خطة علاج فردية", "Personalized treatment plan"],
      ["متابعة رقمية مستمرة", "Continuous digital follow-up"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "🦴",
    t: ["العظام والمفاصل", "Orthopedics"],
    d: [
      "علاج إصابات وتأهيل حركي متخصص.",
      "Injury treatment and specialized mobility rehab.",
    ],
    full: [
      "علاج إصابات الملاعب والكسور، مع برامج تأهيل حركي مصممة حسب حالتك.",
      "Treatment for sports injuries and fractures, with mobility rehab programs tailored to your case.",
    ],
    feats: [
      ["أشعة وتصوير فوري", "Instant imaging & X-ray"],
      ["علاج طبيعي متخصص", "Specialized physiotherapy"],
      ["متابعة بعد الجراحة", "Post-surgery follow-up"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "🦷",
    t: ["طب الأسنان", "Dentistry"],
    d: [
      "تجميل وعلاج وزراعة بأحدث التقنيات.",
      "Cosmetic, treatment & implants with the latest tech.",
    ],
    full: [
      "من التنظيف والتبييض حتى زراعة الأسنان، بفريق متخصص وأجهزة رقمية حديثة.",
      "From cleaning and whitening to dental implants, with a specialized team and modern digital equipment.",
    ],
    feats: [
      ["فحص وتنظيف (اسأل عن الأسعار)", "Checkup & cleaning (ask about prices)"],
      ["زراعة أسنان", "Dental implants"],
      ["تقويم شفاف", "Clear aligners"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "👶",
    t: ["طب الأطفال", "Pediatrics"],
    d: [
      "رعاية متكاملة لصغارك في أجواء مريحة، من الفحص الدوري حتى التطعيمات.",
      "Complete care for your kids in a comfortable setting, from checkups to vaccinations.",
    ],
    full: [
      "قسم مخصص للأطفال بأجواء مريحة، يشمل التطعيمات والفحوصات الدورية ومتابعة النمو.",
      "A dedicated kid-friendly department covering vaccinations, regular checkups and growth monitoring.",
    ],
    feats: [
      ["أجواء مريحة للصغار", "Kid-friendly environment"],
      ["متابعة النمو والتطعيمات", "Growth & vaccination tracking"],
      ["معلومات الطوارئ تُنشر بعد تأكيدها", "Emergency details published once confirmed"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "🧠",
    t: ["الصحة النفسية", "Mental Health"],
    d: [
      "دعم نفسي متكامل ضمن خطة العلاج.",
      "Integrated mental health support within your care plan.",
    ],
    full: [
      "جلسات دعم نفسي فردية وجماعية مع مختصين، ضمن رؤية شاملة للعلاج الجسدي والنفسي معًا.",
      "Individual and group therapy sessions with specialists, as part of a holistic view combining physical and mental care.",
    ],
    feats: [
      ["جلسات فردية وجماعية", "Individual & group sessions"],
      ["سرية تامة", "Complete confidentiality"],
      ["خطة متابعة مرنة", "Flexible follow-up plan"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "🚨",
    t: ["الطوارئ", "Emergency"],
    d: ["معلومات خدمة الطوارئ تُنشر بعد تأكيدها (محتوى تجريبي).", "Emergency service details published once confirmed (demo content)."],
    full: [
      "في حالة طارئة اتصل برقم الطوارئ المحلي أو توجّه لأقرب مستشفى. تفاصيل خدمة طوارئ العيادة غير منشورة بعد (محتوى تجريبي).",
      "In an emergency, call your local emergency number or go to the nearest hospital. Clinic emergency service details are not published yet (demo content).",
    ],
    feats: [
      ["رقم الطوارئ غير منشور بعد", "Emergency number not published yet"],
      ["محتوى تجريبي", "Demo content"],
    ],
    price: ["حسب الحالة", "Based on case"],
  },
  {
    ico: "🤰",
    t: ["الولادة وأمراض النساء", "Obstetrics & Gynecology"],
    d: [
      "متابعة الحمل والولادة ورعاية صحة المرأة بخصوصية تامة.",
      "Pregnancy care, delivery and women's health with complete privacy.",
    ],
    full: [
      "نقدّم متابعة شاملة لفترة الحمل، ولادة آمنة، وفحوصات دورية لصحة المرأة في جميع المراحل العمرية.",
      "We provide complete pregnancy monitoring, safe delivery, and regular checkups for women's health at every life stage.",
    ],
    feats: [
      ["متابعة حمل دورية", "Regular pregnancy monitoring"],
      ["غرف ولادة مجهزة", "Fully equipped delivery rooms"],
      ["استشارات نسائية خاصة", "Private gynecology consultations"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "🧴",
    t: ["الجلدية", "Dermatology"],
    d: [
      "علاج مشاكل البشرة والشعر بأحدث الأجهزة التجميلية والعلاجية.",
      "Skin & hair treatment with the latest cosmetic and medical devices.",
    ],
    full: [
      "تشخيص وعلاج الأمراض الجلدية، وحلول تجميلية متقدمة كالليزر وتقشير البشرة.",
      "Diagnosis and treatment of skin conditions, plus advanced cosmetic solutions like laser and skin peeling.",
    ],
    feats: [
      ["علاج حب الشباب", "Acne treatment"],
      ["جلسات ليزر", "Laser sessions"],
      ["فحص شامل للبشرة", "Full skin screening"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "🩻",
    t: ["التصوير الطبي", "Medical Imaging"],
    d: [
      "أشعة وتصوير رقمي بدقة عالية ونتائج فورية.",
      "High-resolution digital imaging with instant results.",
    ],
    full: [
      "أجهزة أشعة سينية، رنين مغناطيسي، وسونار بأحدث التقنيات مع تقارير رقمية سريعة.",
      "X-ray, MRI and ultrasound equipment with the latest technology and fast digital reports.",
    ],
    feats: [
      ["أشعة سينية ورنين مغناطيسي", "X-ray & MRI"],
      ["سونار ثلاثي الأبعاد", "3D ultrasound"],
      ["نتائج خلال ساعات", "Results within hours"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
  {
    ico: "💊",
    t: ["الصيدلية", "Pharmacy"],
    d: [
      "صيدلية داخلية متكاملة لصرف الأدوية والاستشارة الدوائية.",
      "An in-house pharmacy for medication and pharmaceutical consultation.",
    ],
    full: [
      "صيدلية العيادة توفر الأدوية الموصوفة فورًا مع استشارة صيدلاني مختص واستفسارات مجانية.",
      "Our clinic pharmacy provides prescribed medication instantly, with free consultation from a specialized pharmacist.",
    ],
    feats: [
      ["توفير فوري للأدوية", "Instant medication availability"],
      ["استشارة صيدلانية مجانية", "Free pharmacist consultation"],
      ["توصيل للمنازل", "Home delivery"],
    ],
    price: ["أسعار الأدوية حسب الوصفة", "Prices vary by prescription"],
  },
  {
    ico: "🧪",
    t: ["الفحوصات المخبرية", "Laboratory Tests"],
    d: [
      "تحاليل دم وفحوصات شاملة بنتائج سريعة ودقيقة.",
      "Blood tests and full lab screening with fast, accurate results.",
    ],
    full: [
      "مختبر مجهز بأحدث الأجهزة لتحاليل الدم والفحوصات الشاملة، مع إرسال النتائج رقميًا فور جهوزيتها.",
      "A fully equipped lab for blood tests and comprehensive screening, with results sent digitally as soon as they're ready.",
    ],
    feats: [
      ["نتائج خلال 24 ساعة", "Results within 24h"],
      ["فحص شامل دوري", "Regular full screening"],
      ["إرسال النتائج رقميًا", "Digital result delivery"],
    ],
    price: ["السعر يُؤكد عند الحجز (محتوى تجريبي)", "Price confirmed when booking (demo content)"],
  },
];

/* صور الخدمات (Unsplash) — بنفس ترتيب مصفوفة services */
const SVC_IMG = [
  "1532938911079-1b06ac7ceec7", // القلب: سماعة طبية
  "1649751361457-01d3a696c7e6", // العظام: فحص الساق
  "1606811971618-4486d14f3f99", // الأسنان: فحص أسنان
  "1632052999447-e542d08d4f7d", // الأطفال: فحص رضيع بالسماعة
  "1758273240631-59d44c8f5b66", // الصحة النفسية: جلسة مع معالجة
  "1619025873875-59dfdd2bbbd6", // الطوارئ: سيارة إسعاف
  "1632053652571-a6a45052bbbd", // النساء والولادة: طبيبة مع حامل
  "1713085085470-fba013d67e65", // الجلدية: علاج بشرة عند طبيب
  "1758691462353-36b215702253", // التصوير: طبيب يعرض صور أشعة
  "1471864190281-a93a3070b6de", // الصيدلية: أدوية
  "1606206591513-adbfbdd7a177", // المخبر: أنابيب فحص الدم
];
services.forEach((x, i) => { x.img = SVC_IMG[i]; });
/* بطاقات الخدمات: خدمات لوحة التحكم المعلَّمة «تظهر في الموقع» (ClinicWeb › الخدمات: الاسم والسعر والوصف والتخصص)،
   وإن لم تُعلَّم أي خدمة (أو تعذّر الاتصال) تبقى البطاقات الافتراضية أعلاه. */
let svcList = services;
function svcTemplate(name) { // أقرب بطاقة افتراضية بالكلمات المفتاحية: تُستعار منها الصورة والأيقونة والمزايا إن لم تُحدَّد في اللوحة
  const want = new Set(specToks(name));
  let best = null, bestN = 0;
  for (const t of services) { const n = specToks(t.t[0]).filter((w) => want.has(w)).length; if (n > bestN) { best = t; bestN = n; } }
  return best;
}
function buildPanelServices(list) {
  return list.map((x) => {
    const ar = String(x.name || "").trim(), en = String(x.nameEn || "").trim() || ar, tpl = svcTemplate(ar) || {};
    const desc = String(x.desc || "").trim(), descEn = String(x.descEn || "").trim();
    const d = [desc || (tpl.d && tpl.d[0]) || "", descEn || desc || (tpl.d && tpl.d[1]) || ""];
    const price = Number(x.price) > 0 ? [`${x.price} شيكل`, `${x.price} ILS`] : ["حسب الحالة", "Based on case"];
    return { panel: true, ico: String(x.icon || "").trim() || tpl.ico || "🩺", t: [ar, en], d, full: desc ? d : tpl.full || d, feats: tpl.feats || [], price, img: tpl.img, specName: String(x.specialty || "") };
  });
}
const deptOf = (s) => (s.panel ? s.specName : s.t[0]); // اسم القسم الذي يضبطه زر الحجز في البطاقة
const svcImg = (id) =>
  `<img class="b-photo" src="https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=75" alt="" loading="lazy" onerror="this.remove()">`;

function renderServices() {
  let ci = 0;
  document.getElementById("bentoGrid").innerHTML = svcList
    .map((s, i) => {
      let bg;
      const cls = i === 0 ? "b1" : [5, 8, 9].includes(i) ? "b-wide" : "";
      if (cls === "b1") {
        bg = "linear-gradient(150deg,var(--teal),var(--teal-d))";
      } else {
        const pair = servicePalette[ci % servicePalette.length].split("-");
        ci++;
        bg = `linear-gradient(150deg,${pair[0]},${pair[1]})`;
      }
      return `<button class="b-card ${cls}" style="background:${bg}" data-i="${i}">${s.img ? svcImg(s.img) : ""}<span class="ico">${escH(s.ico)}</span><h3>${escH(s.t[lang === "ar" ? 0 : 1])}</h3><p>${escH(s.d[lang === "ar" ? 0 : 1])}</p><span class="more">${lang === "ar" ? "اضغط للتفاصيل" : "Click for details"} ←</span></button>`;
    })
    .join("");
  document
    .querySelectorAll(".b-card")
    .forEach((el) =>
      el.addEventListener("click", () => openModal(svcList[+el.dataset.i])),
    );
}

function openModal(s) {
  const l = lang === "ar" ? 0 : 1;
  document.getElementById("modalContent").innerHTML =
    `<button class="modal-close" id="modalClose">✕</button><div class="modal-ico" style="background:var(--teal)">${escH(s.ico)}</div><h3>${escH(s.t[l])}</h3><p>${escH(s.full[l])}</p>${s.feats.length ? `<ul class="modal-list">${s.feats.map((f) => `<li>${f[l]}</li>`).join("")}</ul>` : ""}${modalDocs(s, l)}<div class="modal-price">${escH(s.price[l])}</div><a href="#appointment" class="btn btn-solid" style="width:100%;justify-content:center" id="modalBook">${t("cta_book")}</a>`;
  document.getElementById("serviceModal").classList.add("open");
  document.getElementById("modalClose").addEventListener("click", closeModal);
  document.getElementById("modalBook").addEventListener("click", () => {
    presetDept(deptOf(s));
    closeModal();
  });
}

/* أطباء القسم المرتبط (تخصص اللوحة المطابق لاسم الخدمة) داخل نافذة التفاصيل */
function modalDocs(s, l) {
  const spec = matchSpec(deptOf(s));
  const docs = spec ? doctorsData.filter((d) => d.s[0] === spec.name) : [];
  if (!docs.length) return "";
  return `<div class="modal-docs"><small>${lang === "ar" ? "أطباء القسم" : "Doctors in this department"}</small>${docs
    .map((d) => `<span class="md-chip">${d.photo ? `<img src="${d.photo}" alt="">` : `<b style="background:${d.c}">${escH(l ? d.en : d.i)}</b>`}${escH(d.n[l])}</span>`)
    .join("")}</div>`;
}

function closeModal() {
  document.getElementById("serviceModal").classList.remove("open");
}

document.getElementById("serviceModal").addEventListener("click", (e) => {
  if (e.target.id === "serviceModal") closeModal();
});

/* الأقسام = تخصصات لوحة التحكم (ClinicWeb › التخصصات). تُجلب مع الأطباء في loadClinicDoctors؛ لا قائمة ثابتة هنا.
   أي اسم قسم داخل الموقع (بطاقات الخدمات، فاحص الأعراض) يُربط بتخصص اللوحة بمطابقة الكلمات المفتاحية (matchSpec). */
let deptsData = []; // [{id, name, nameEn}]
const escH = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const escapeHtml = escH;
const normAr = (v) => String(v || "").replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim().toLowerCase();
const SPEC_STOP = new Set(["طب", "و", "امراض", "وامراض", "قسم", "عياده", "صحه"]);
const SPEC_STEM = { نسائيه: "نساء", ولاده: "نساء", جلديه: "جلد", جلديات: "جلد", باطنيه: "باطن", قلبيه: "قلب", عظميه: "عظام", نفسيه: "نفس", نفسي: "نفس", اشعه: "تصوير", تحليل: "مخبر", تحاليل: "مخبر", مخبريه: "مخبر", صيدليه: "صيدل", اطفال: "اطفال", طوارئ: "طوارئ" };
const specToks = (v) => normAr(v).split(/[\s/،,\-–]+/).map((w) => w.replace(/^(وال|ال)(?=.{3})/, "")).map((w) => SPEC_STEM[w] || w).filter((w) => w.length >= 3 && !SPEC_STOP.has(w));
function matchSpec(name) {
  if (!name || !deptsData.length) return null;
  const exact = deptsData.find((d) => normAr(d.name) === normAr(name));
  if (exact) return exact;
  const want = new Set(specToks(name));
  let best = null, bestN = 0;
  for (const d of deptsData) { const n = specToks(d.name).filter((w) => want.has(w)).length; if (n > bestN) { best = d; bestN = n; } }
  return best;
}
function presetDept(nameAr) {
  const spec = matchSpec(nameAr);
  if (!spec) return;
  document.getElementById("fdept").value = spec.name;
  renderDoctorSelect();
}

/* GALLERY / CERTIFICATIONS / ABOUT / TESTIMONIALS are rendered from
   GET /api/public/settings by applyPublicSiteSettings() — no demo fallback. */
const journeySteps = [
  {
    n: "١",
    ico: "📅",
    t: ["الحجز", "Booking"],
    d: [
      "احجز موعدك أونلاين خلال دقيقة واحدة.",
      "Book your appointment online in a minute.",
    ],
  },
  {
    n: "٢",
    ico: "🩺",
    t: ["الفحص", "Examination"],
    d: [
      "استماع عميق وفحص دقيق لحالتك.",
      "Deep listening and a precise checkup.",
    ],
  },
  {
    n: "٣",
    ico: "📋",
    t: ["الخطة", "Plan"],
    d: [
      "خطة علاجية مصممة خصيصًا لك.",
      "A treatment plan designed just for you.",
    ],
  },
  {
    n: "٤",
    ico: "🔁",
    t: ["المتابعة", "Follow-up"],
    d: [
      "متابعة دورية وتقارير رقمية بعد كل زيارة.",
      "Regular follow-up and digital reports after every visit.",
    ],
  },
];

function renderJourney() {
  const l = lang === "ar" ? 0 : 1;
  document.getElementById("journeyGrid").innerHTML = journeySteps
    .map(
      (j, i) =>
        `<div class="jstep"><div class="n">${lang === "ar" ? j.n : i + 1}<span class="jico" aria-hidden="true">${j.ico}</span></div><h3>${j.t[l]}</h3><p>${j.d[l]}</p></div>`,
    )
    .join("");
}

const flipData = [
  {
    i: "⏱️",
    t: ["تأكيد سريع", "Fast Confirm"],
    d: ["تأكيد الموعد خلال 24 ساعة.", "Appointment confirmed within 24h."],
  },
  {
    i: "🔒",
    t: ["خصوصية البيانات", "Data privacy"],
    d: [
      "نحرص على حماية بياناتك وعدم مشاركتها دون إذنك.",
      "We protect your data and do not share it without your consent.",
    ],
  },
  {
    i: "📱",
    t: ["متابعة رقمية", "Digital Follow-up"],
    d: ["تقارير وتذكيرات فورية.", "Instant reports and reminders."],
  },
  {
    i: "🏆",
    t: ["فريق طبي", "Medical team"],
    d: ["مؤهلات الفريق تُنشر بعد توثيقها (محتوى تجريبي).", "Team credentials published once verified (demo content)."],
  },
];

function renderFlip() {
  const l = lang === "ar" ? 0 : 1;
  document.getElementById("flipGrid").innerHTML = flipData
    .map(
      (f) =>
        `<div class="flip-card"><div class="flip-inner"><div class="flip-front"><div class="fi">${f.i}</div><b>${f.t[l]}</b></div><div class="flip-back"><p>${f.d[l]}</p></div></div></div>`,
    )
    .join("");
}

/* الأطباء: لوحة التحكم (ClinicWeb) هي المصدر الوحيد للأسماء والتخصصات — تُجلب عبر clinicServer.doctors() فيطابق الحجز الاسم حرفياً.
   لا توجد قائمة ثابتة هنا عمداً: أي طبيب ثابت غير موجود في اللوحة كان يُحوَّل حجزه بصمت إلى طبيب آخر. */
let doctorsData = [];
let doctorsState = "loading"; // loading | ok | off
const SPEC_EN = { "باطنية": "Internal Medicine", "الباطنية": "Internal Medicine", "أسنان": "Dentistry", "طب الأسنان": "Dentistry", "أطفال": "Pediatrics", "طب الأطفال": "Pediatrics", "قلب": "Cardiology", "طب القلب": "Cardiology", "عظام": "Orthopedics", "العظام والمفاصل": "Orthopedics", "جلدية": "Dermatology", "نسائية": "Gynecology", "عيون": "Ophthalmology", "أنف وأذن وحنجرة": "ENT", "علاج طبيعي": "Physiotherapy", "الطوارئ": "Emergency", "طب الطوارئ": "Emergency Medicine" };
const DOC_GRADS = ["linear-gradient(150deg,#0F8A78,#0B5F52)", "linear-gradient(150deg,#FF7A59,#D95C3D)", "linear-gradient(150deg,#4E9BD9,#2A6CA8)", "linear-gradient(150deg,#8E6FE0,#5A3FAE)", "linear-gradient(150deg,#EF6259,#C23B32)"];
function docInitials(name, latin) {
  const w = String(name || "").replace(/^(د\.?|dr\.?)\s+/i, "").trim().split(/\s+/).filter(Boolean);
  const a = (w[0] || "•")[0], b = w[1] ? w[1][0] : "";
  return latin ? (a + (b ? "." + b : "")).toUpperCase() : a + (b ? "." + b : "");
}
/* ساعات الدوام: المصدر الموحد هو إعدادات إدارة الصفحة الرئيسية (ClinicSetting عبر الخادم).
   الافتراضي عند غياب الإعدادات 8–17 (نفس افتراضيات ClinicSetting) والجمعة مغلقة. */
let siteWork = { open: 8, close: 17, text: "", textEn: "" };
let sitePhone = "";
let refreshLiveStrip = null;
const fmtHour = (h, l) => `${h % 12 || 12}${l ? (h % 24 < 12 ? "am" : "pm") : h % 24 < 12 ? "ص" : "م"}`;
function workText(l) { // l: 0 عربي، 1 إنجليزي
  const custom = l ? siteWork.textEn : siteWork.text;
  if (custom) return custom;
  return l ? `Sat–Thu: ${fmtHour(siteWork.open, 1)}–${fmtHour(siteWork.close, 1)}` : `السبت–الخميس: ${fmtHour(siteWork.open, 0)}–${fmtHour(siteWork.close, 0)}`;
}
/* Public site settings helpers: server values are decoded and rendered as text only
   (never raw innerHTML); links are accepted only with safe schemes and hidden otherwise. */
const decHtml = (v) =>
  String(v == null ? "" : v)
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
const decText = (v) => decHtml(v).trim();
function pairText(ar, en) {
  const a = decText(ar), e = decText(en);
  return lang === "ar" ? a || e : e || a;
}
const SAFE_IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const safeImage = (v) => (typeof v === "string" && SAFE_IMG_RE.test(v) ? v : "");
function safeHttpUrl(raw) {
  const v = decText(raw);
  if (!v || v.length > 500 || /[\u0000-\u001f\u007f\s]/.test(v)) return "";
  try {
    const u = new URL(v);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? v : "";
  } catch (e) {
    return "";
  }
}
function safeEmail(raw) {
  const v = decText(raw);
  if (!v || v.length > 120 || /[\s<>"'\u0000-\u001f]/.test(v)) return "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : "";
}
function phoneDigits(raw) {
  return decHtml(raw).replace(/\D/g, "");
}
function safeTelHref(raw) {
  const d = phoneDigits(raw);
  if (d.length < 7 || d.length > 15) return "";
  const plus = decText(raw).startsWith("+") ? "+" : "";
  return "tel:" + plus + d;
}
function safeWhatsApp(raw) {
  const d = phoneDigits(raw);
  return d.length >= 7 && d.length <= 15 ? "https://wa.me/" + d : "";
}
function mapCoords(s) {
  if (!s || s.map_lat === null || s.map_lat === undefined || s.map_lng === null || s.map_lng === undefined) return null;
  const lat = Number(s.map_lat), lng = Number(s.map_lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}
function setSiteWork(open, close, hours, hoursEn) {
  const o = Number(open), c = Number(close);
  if (open !== null && open !== undefined && close !== null && close !== undefined && Number.isInteger(o) && Number.isInteger(c) && o >= 0 && c <= 24 && o < c) {
    siteWork = { open: o, close: c, text: decText(hours), textEn: decText(hoursEn) };
  } else {
    siteWork = { open: 8, close: 17, text: "", textEn: "" };
  }
}
function applySiteInfo(site) {
  if (site && typeof site === "object") {
    setSiteWork(site.open, site.close, site.hours, site.hoursEn);
    const phone = decText(site.phone);
    sitePhone = safeTelHref(phone) ? phone : "";
  } else {
    setSiteWork(null);
    sitePhone = "";
  }
  if (refreshLiveStrip) refreshLiveStrip();
  if (typeof refreshBookingNotice === "function") refreshBookingNotice();
}
const PHOTO_OK = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
function toDoctor(d, i) {
  const ar = String(d.name || "").trim(), en = String(d.nameEn || "").trim(), sp = String(d.specialty || "").trim();
  const spec = deptsData.find((x) => x.name === sp), bio = String(d.bio || "").trim(), bioEn = String(d.bioEn || "").trim();
  return {
    id: d.id, i: docInitials(ar), en: docInitials(en || ar, !!en), c: DOC_GRADS[i % DOC_GRADS.length], n: [ar, en || ar],
    s: [sp, (spec && spec.nameEn) || SPEC_EN[sp] || sp],
    photo: PHOTO_OK.test(d.photo || "") ? d.photo : "", // صورة اللوحة (data URI مُصغَّرة) فقط
    bio: [bio, bioEn || bio],
  };
}
/* اختيار طبيب من بطاقته: يضبط القسم أولاً (قائمة الأطباء مفلترة بالقسم) ثم الطبيب */
function pickDoctor(d) {
  const dept = document.getElementById("fdept");
  if ([...dept.options].some((o) => o.value === d.s[0])) dept.value = d.s[0];
  renderDoctorSelect();
  document.getElementById("fdoctor").value = d.n[0];
}

function renderDoctors() {
  const l = lang === "ar" ? 0 : 1;
  const grid = document.getElementById("docGrid");
  if (!doctorsData.length) {
    grid.innerHTML = doctorsState === "loading" ? "" : `<p class="doc-empty" style="grid-column:1/-1;text-align:center;opacity:.75">${lang === "ar" ? "قائمة الأطباء غير متاحة حاليًا." : "The doctors list is unavailable right now."}</p>`;
    return;
  }
  grid.innerHTML = doctorsData
    .map(
      (d, i) =>
        `<div class="doc-card"><div class="dc-photo" style="background:${d.c}"><b>${lang === "ar" ? d.i : d.en}</b>${d.photo ? `<img src="${d.photo}" alt="${escH(d.n[l])}" loading="lazy">` : ""}<span class="dc-tag">${escH(d.s[l])}</span></div><div class="dc-body"><h3>${escH(d.n[l])}</h3><p class="dc-avail">🕘 ${escH(workText(l).replace(/:\s*/, " · "))}</p><div class="dc-actions"><button class="btn btn-solid doc-book-btn" data-i="${i}">${lang === "ar" ? "احجز مع الطبيب" : "Book now"}</button><button class="btn btn-ghost doc-bio-btn" data-b="${i}">${lang === "ar" ? "نبذة" : "About"}</button></div></div></div>`,
    )
    .join("");
  document.querySelectorAll(".doc-book-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      pickDoctor(doctorsData[+btn.dataset.i]);
      document
        .getElementById("appointment")
        .scrollIntoView({ behavior: "smooth" });
    }),
  );
}

function renderDoctorSelect() {
  const l = lang === "ar" ? 0 : 1, sel = document.getElementById("fdoctor"), keep = sel.value;
  const dept = document.getElementById("fdept").value;
  const ofDept = doctorsData.filter((d) => d.s[0] === dept);
  const list = ofDept.length ? ofDept : doctorsData; // قسم بلا أطباء: اعرض الجميع بدل قائمة فارغة
  sel.innerHTML = [`<option value="">${lang === "ar" ? "بدون تفضيل" : "No preference"}</option>`]
    .concat(list.map((d) => `<option value="${escH(d.n[0])}">${escH(d.n[l])}</option>`)).join("");
  if (keep && list.some((d) => d.n[0] === keep)) sel.value = keep;
}
document.getElementById("fdept").addEventListener("change", renderDoctorSelect);

const faqData = [
  {
    q: ["كيف أحجز موعدًا؟", "How do I book?"],
    a: [
      "عبر نموذج الحجز في الموقع أو الاتصال المباشر، ونؤكد الموعد خلال 24 ساعة.",
      "Through the booking form or by calling us directly — confirmed within 24 hours.",
    ],
  },
  {
    q: [
      "هل تتوفر خدمة الطوارئ ليلًا؟",
      "Is emergency care available at night?",
    ],
    a: [
      "خدمة الطوارئ الليلية غير مؤكدة في هذا المحتوى التجريبي. في حالة طارئة اتصل برقم الطوارئ المحلي أو توجّه لأقرب مستشفى.",
      "Night emergency service is not confirmed in this demo content. In an emergency, call your local emergency number or go to the nearest hospital.",
    ],
  },
  {
    q: ["هل يمكن إلغاء أو تعديل الموعد؟", "Can I cancel or reschedule?"],
    a: [
      "يمكنك التعديل أو الإلغاء حتى 12 ساعة قبل الموعد دون أي رسوم.",
      "You can reschedule or cancel up to 12 hours before, free of charge.",
    ],
  },
  {
    q: [
      "هل التقارير الطبية متاحة إلكترونيًا؟",
      "Are reports available digitally?",
    ],
    a: [
      "نعم، تصلك نسخة رقمية من تقريرك بعد كل زيارة مباشرة.",
      "Yes, you receive a digital copy right after every visit.",
    ],
  },
];

function renderFaq() {
  const l = lang === "ar" ? 0 : 1;
  document.getElementById("faqList").innerHTML = faqData
    .map(
      (f) =>
        `<div class="faq-item"><button class="faq-q">${f.q[l]}<span class="plus">+</span></button><div class="faq-a"><p>${f.a[l]}</p></div></div>`,
    )
    .join("");
  document.querySelectorAll(".faq-item").forEach((item) => {
    const q = item.querySelector(".faq-q"),
      a = item.querySelector(".faq-a");
    q.addEventListener("click", () => {
      const open = item.classList.contains("open");
      document.querySelectorAll(".faq-item").forEach((o) => {
        o.classList.remove("open");
        o.querySelector(".faq-a").style.maxHeight = null;
      });
      if (!open) {
        item.classList.add("open");
        a.style.maxHeight = a.scrollHeight + "px";
      }
    });
  });
}

function renderDepts() {
  const sel = document.getElementById("fdept"), keep = sel.value;
  sel.innerHTML = deptsData.length
    ? deptsData.map((d) => `<option value="${escH(d.name)}">${escH(lang === "ar" ? d.name : d.nameEn || SPEC_EN[d.name] || d.name)}</option>`).join("")
    : `<option value="">${lang === "ar" ? "الأقسام غير متاحة حاليًا" : "Departments unavailable"}</option>`;
  if (keep && deptsData.some((d) => d.name === keep)) sel.value = keep;
  renderDoctorSelect(); // قائمة الأطباء تتبع القسم المختار
}

function applyLang(l) {
  lang = l;
  root.lang = l;
  root.dir = l === "ar" ? "rtl" : "ltr";
  document
    .querySelectorAll("[data-i18n]")
    .forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.getElementById("langBtn").textContent = l === "ar" ? "EN" : "AR";
  renderServices();
  renderJourney();
  renderFlip();
  renderDoctors();
  renderDoctorSelect();
  renderFaq();
  renderDepts();
  applyPublicSiteSettings();
  renderAnnounce();
  renderTrust();
  refreshBookingNotice();
  try {
    localStorage.setItem("nabd_lang", l);
  } catch (e) {}
}

document
  .getElementById("langBtn")
  .addEventListener("click", () => applyLang(lang === "ar" ? "en" : "ar"));

function applyTheme(th) {
  theme = th;
  root.dataset.theme = th;
  document.getElementById("themeBtn").textContent = th === "dark" ? "☀️" : "🌙";
  try {
    localStorage.setItem("nabd_theme", th);
  } catch (e) {}
}

document
  .getElementById("themeBtn")
  .addEventListener("click", () =>
    applyTheme(theme === "dark" ? "light" : "dark"),
  );

/* Announcement + Trust Tickers */
const announceData = [
  [
    "📋 محتوى تجريبي — العروض تُنشر بعد اعتمادها",
    "📋 Demo content — offers are published once approved",
  ],
  ["📱 احجز موعدك أونلاين في أقل من دقيقة", "📱 Book online in under a minute"],
  [
    "📋 معلومات العيادة قيد التحديث قبل الإطلاق",
    "📋 Clinic information is being updated before launch",
  ],
];

function renderAnnounce() {
  const l = lang === "ar" ? 0 : 1,
    m = announceData.map((x) => x[l]);
  document.getElementById("announceTrack").innerHTML = m
    .concat(m, m, m, m)
    .map((x) => `<span>${x}</span>`)
    .join("");
}

const badgesData = [
  ["📋 محتوى تجريبي قبل الإطلاق", "📋 Demo content before launch"],
  ["📅 حجز موعد إلكتروني", "📅 Online appointment booking"],
  ["🔒 خصوصية بياناتك مهمة", "🔒 Your data privacy matters"],
  ["⭐ تقييمات موثقة تُنشر لاحقًا", "⭐ Verified ratings published later"],
  ["🩺 فريق طبي متعدد التخصصات", "🩺 Multi-specialty medical team"],
];

function renderTrust() {
  const l = lang === "ar" ? 0 : 1,
    m = badgesData.map((x) => x[l]);
  document.getElementById("trustTrack").innerHTML = m
    .concat(m, m, m, m)
    .map((x) => `<span>${x}</span>`)
    .join("");
}

/* Rotating Hero Word — typing effect */
let wi = 0;
const rw = document.getElementById("rotateWord");
(function typeLoop() {
  const RMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  rw.classList.add("typing");
  let pos = rw.textContent.length,
    dir = -1;
  function step() {
    const list = words[lang],
      w = list[wi % list.length];
    if (RMq.matches) {
      wi = (wi + 1) % list.length;
      rw.textContent = list[wi];
      return setTimeout(step, 2600);
    }
    if (dir === 1) {
      pos++;
      rw.textContent = w.slice(0, pos);
      if (pos >= w.length) {
        dir = -1;
        return setTimeout(step, 1800);
      }
      return setTimeout(step, 90);
    }
    pos = Math.min(pos, w.length) - 1;
    rw.textContent = w.slice(0, Math.max(pos, 0));
    if (pos <= 0) {
      dir = 1;
      wi = (wi + 1) % list.length;
      return setTimeout(step, 320);
    }
    setTimeout(step, 45);
  }
  setTimeout(step, 2200);
})();

/* Scroll Progress & Top Button */
window.addEventListener("scroll", () => {
  const h = document.documentElement,
    p = h.scrollTop / (h.scrollHeight - h.clientHeight);
  document.getElementById("progress").style.transform = `scaleX(${p})`;
  document.getElementById("topBtn").classList.toggle("show", h.scrollTop > 500);
});

document
  .getElementById("topBtn")
  .addEventListener("click", () =>
    window.scrollTo({ top: 0, behavior: "smooth" }),
  );

/* Reveal Animations */
const obs = new IntersectionObserver(
  (es) =>
    es.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add("in");
        obs.unobserve(e.target);
      }
    }),
  { threshold: 0.12 },
);

document.querySelectorAll(".reveal").forEach((el) => obs.observe(el));

/* Number Counters */
document.querySelectorAll("[data-count]").forEach((el) => {
  const cobs = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          const tgt = +el.dataset.count;
          let c = 0;
          const s = Math.max(1, Math.ceil(tgt / 50));
          const iv = setInterval(() => {
            c += s;
            if (c >= tgt) {
              c = tgt;
              clearInterval(iv);
            }
            el.textContent = c;
          }, 25);
          cobs.unobserve(el);
        }
      }),
    { threshold: 0.4 },
  );
  cobs.observe(el);
});

/* 3D Tilt on Hero Vitals Card */

const hv = document.getElementById("heroVisual"),
  tc = document.getElementById("tiltCard");
if (hv && tc) {
  hv.addEventListener("mousemove", (e) => {
    const r = hv.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width - 0.5,
      y = (e.clientY - r.top) / r.height - 0.5;
    tc.style.transform = `rotateY(${x * 8}deg) rotateX(${-y * 8}deg)`;
  });
  hv.addEventListener("mouseleave", () => {
    tc.style.transform = "rotateY(0) rotateX(0)";
  });
}

/* Doctors Carousel Controls */
const dg = document.getElementById("docGrid");
const cNext = document.getElementById("cNext");
const cPrev = document.getElementById("cPrev");
if (dg && cNext) cNext.addEventListener("click", () => dg.scrollBy({ left: -260 * dirS(), behavior: "smooth" }));
if (dg && cPrev) cPrev.addEventListener("click", () => dg.scrollBy({ left: 260 * dirS(), behavior: "smooth" }));

/* Appointment Form Handling — الحجز يُسجَّل في قاعدة بيانات نظام العيادة عبر POST /api/public/book فقط.
   أُلغي وضع الجسر المحلي (localStorage) نهائياً: لا يُعرض رمز حجز إلا بعد نجاح الخادم الفعلي. */
const CLINIC_API = ""; // "" = نفس النطاق | "https://clinic.example.com" = خادم على نطاق آخر
const clinicServer = (() => {
  const base = CLINIC_API.replace(/\/+$/, "");
  async function request(url, opts, ms) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(base + url, Object.assign({}, opts, { signal: ctl.signal })); }
    finally { clearTimeout(t); }
  }
  async function book(data) {
    if (!/^https?:$/.test(location.protocol)) return { ok: false, error: "offline" };
    try {
      const r = await request("/api/public/book", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      }, 10000);
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.ok) return j;
      if (r.status === 429) return { ok: false, error: "rate" };
      if (j && typeof j.error === "string" && j.error) return { ok: false, error: j.error };
      return { ok: false, error: "offline" };
    } catch (e) {
      return { ok: false, error: "offline" };
    }
  }
  async function doctors() {
    if (!/^https?:$/.test(location.protocol)) return { ok: false, error: "offline" };
    try {
      const r = await request("/api/public/doctors", { cache: "no-store" }, 10000);
      const j = await r.json().catch(() => null);
      return r.ok && j && j.ok ? j : { ok: false, error: "offline" };
    } catch (e) {
      return { ok: false, error: "offline" };
    }
  }
  async function settings() {
    if (!/^https?:$/.test(location.protocol)) return { ok: false, error: "offline" };
    try {
      const r = await request("/api/public/settings", { cache: "no-store" }, 10000);
      const j = await r.json().catch(() => null);
      return r.ok && j && typeof j === "object" ? { ok: true, data: j } : { ok: false, error: "offline" };
    } catch (e) {
      return { ok: false, error: "offline" };
    }
  }
  return { book, doctors, settings };
})();

/* Public site settings: fetched once and stored in one state object (no refetch on language switch).
   Every admin-managed field is rendered as safe text/safe links (never raw innerHTML); empty fields
   hide their item/section and there is no demo fallback when the request fails. */
let publicSiteSettings = null;
let publicSiteSettingsTried = false;
function applyPublicLogo(logo) {
  const safe = safeImage(logo);
  document.querySelectorAll(".brand").forEach((brand) => {
    const img = brand.querySelector("img.brand-logo");
    const svg = brand.querySelector("svg.logo-mark");
    if (!img) return;
    if (safe) {
      img.src = safe;
      img.hidden = false;
      if (svg) svg.style.display = "none";
    } else {
      img.hidden = true;
      img.removeAttribute("src");
      if (svg) svg.style.display = "";
    }
  });
}
const SOCIAL_KEYS = [
  ["facebook", "📘", "فيسبوك", "Facebook"],
  ["instagram", "📷", "إنستغرام", "Instagram"],
  ["twitter", "🔗", "إكس", "X"],
  ["tiktok", "💬", "تيك توك", "TikTok"],
  ["youtube", "🖥️", "يوتيوب", "YouTube"],
];
function applyPublicSiteSettings() {
  const byId = (id) => document.getElementById(id);
  const s = publicSiteSettings && typeof publicSiteSettings === "object" ? publicSiteSettings : null;
  applyPublicLogo(s ? s.logo : "");

  ["about", "gallery", "certifications", "testimonials", "location", "footContactCol", "footHoursCol", "footSocial", "emergencyBlock", "waBtn"].forEach((id) => {
    const el = byId(id);
    if (el) el.dataset.admin = "1";
  });
  const galleryGrid = byId("galleryGrid");
  if (galleryGrid) galleryGrid.classList.add("admin-grid");
  const track = byId("track");
  if (track) track.classList.add("reviews-static");

  // Reset every admin-driven part first (safe fallback: hidden/empty, no demo content).
  const resetText = (id) => {
    const el = byId(id);
    if (el) el.textContent = "";
  };
  const hide = (id, flag) => {
    const el = byId(id);
    if (el) el.hidden = !!flag;
  };
  const clearLink = (id) => {
    const el = byId(id);
    if (!el) return;
    el.removeAttribute("href");
    el.textContent = "";
    el.hidden = true;
  };
  const clearFrame = (id) => {
    const el = byId(id);
    if (!el) return;
    el.removeAttribute("src");
    el.hidden = true;
  };

  hide("about", true);
  resetText("aboutText");

  hide("gallery", true);
  hide("discoverHead", true);
  hide("galleryGrid", true);
  hide("techHead", true);
  hide("techGrid", true);
  resetText("discoverTitle");
  resetText("discoverText");
  resetText("techTitle");
  resetText("techText");
  if (galleryGrid) galleryGrid.replaceChildren();
  const techGrid = byId("techGrid");
  if (techGrid) techGrid.replaceChildren();

  hide("certifications", true);
  const certGrid = byId("certGrid");
  if (certGrid) certGrid.replaceChildren();

  hide("testimonials", true);
  if (track) track.replaceChildren();

  hide("location", true);
  const mapWrap = byId("mapWrap");
  if (mapWrap) mapWrap.classList.remove("single");
  hide("mapAddr", true);
  hide("mapHours", true);
  hide("mapEmerg", true);
  clearLink("mapPhoneLink");
  hide("mapPhone", true);
  resetText("mapAddrText");
  resetText("mapHoursText");
  resetText("mapEmergText");
  const mapDirections = byId("mapDirections");
  if (mapDirections) {
    mapDirections.removeAttribute("href");
    mapDirections.hidden = true;
  }
  clearFrame("mapFrame");

  hide("footContactCol", true);
  hide("footAddrLi", true);
  hide("footPhoneLi", true);
  hide("footEmailLi", true);
  resetText("footAddr");
  clearLink("footPhone");
  clearLink("footEmail");
  hide("footHoursCol", true);
  hide("footHoursLi", true);
  hide("footEmergLi", true);
  resetText("footHours");
  resetText("footEmerg");
  clearFrame("footMapFrame");
  hide("footMap", true);
  const footSocial = byId("footSocial");
  if (footSocial) {
    footSocial.replaceChildren();
    footSocial.hidden = true;
  }
  const waBtn = byId("waBtn");
  if (waBtn) {
    waBtn.removeAttribute("href");
    waBtn.hidden = true;
  }

  hide("emergencyBlock", true);
  resetText("emgDesc");
  const emgBtn = byId("emgBtn");
  if (emgBtn) {
    emgBtn.removeAttribute("href");
    emgBtn.textContent = "";
    emgBtn.hidden = true;
  }

  if (s) {
    setSiteWork(s.open_hr, s.close_hr, s.hours_ar, s.hours_en);
    const phone = safeTelHref(s.contact_phone) ? decText(s.contact_phone) : "";
    const phoneHref = phone ? safeTelHref(phone) : "";
    sitePhone = phone;
    const email = safeEmail(s.contact_email);
    const addr = pairText(s.address_ar, s.address_en);
    const hoursText = workText(lang === "ar" ? 0 : 1);
    const emergText = pairText(s.emergency_hours_ar, s.emergency_hours_en);
    const coords = mapCoords(s);
    const mapLink = coords ? `https://www.google.com/maps?q=${coords.lat},${coords.lng}` : safeHttpUrl(s.map_url);
    const embedUrl = coords ? `https://www.google.com/maps?q=${coords.lat},${coords.lng}&z=15&output=embed` : "";

    // About
    const aboutVal = pairText(s.about_ar, s.about_en);
    if (aboutVal) {
      const aboutText = byId("aboutText");
      if (aboutText) aboutText.textContent = aboutVal;
      hide("about", false);
    }

    // Discover & tech sections
    const dTitle = pairText(s.discover_title_ar, s.discover_title_en);
    const dText = pairText(s.discover_text_ar, s.discover_text_en);
    const dPhotos = (Array.isArray(s.discover_photos) ? s.discover_photos : []).map(safeImage).filter(Boolean);
    const tTitle = pairText(s.tech_title_ar, s.tech_title_en);
    const tText = pairText(s.tech_text_ar, s.tech_text_en);
    const tPhotos = (Array.isArray(s.tech_photos) ? s.tech_photos : []).map(safeImage).filter(Boolean);
    const discoverHead = byId("discoverHead");
    if (dTitle || dText) {
      const dt = byId("discoverTitle"), dx = byId("discoverText");
      if (dt) {
        dt.textContent = dTitle;
        dt.hidden = !dTitle;
      }
      if (dx) {
        dx.textContent = dText;
        dx.hidden = !dText;
      }
      if (discoverHead) discoverHead.hidden = false;
    }
    if (dPhotos.length && galleryGrid) {
      dPhotos.forEach((src) => {
        const tile = document.createElement("div");
        tile.className = "gallery-tile";
        const img = document.createElement("img");
        img.src = src;
        img.alt = "";
        img.loading = "lazy";
        tile.appendChild(img);
        galleryGrid.appendChild(tile);
      });
      galleryGrid.hidden = false;
    }
    const techHead = byId("techHead");
    if (tTitle || tText) {
      const tt = byId("techTitle"), tx = byId("techText");
      if (tt) {
        tt.textContent = tTitle;
        tt.hidden = !tTitle;
      }
      if (tx) {
        tx.textContent = tText;
        tx.hidden = !tText;
      }
      if (techHead) techHead.hidden = false;
    }
    if (tPhotos.length && techGrid) {
      tPhotos.forEach((src) => {
        const card = document.createElement("div");
        card.className = "tech-card photo-only";
        const wrap = document.createElement("div");
        wrap.className = "tech-img";
        const img = document.createElement("img");
        img.src = src;
        img.alt = "";
        img.loading = "lazy";
        wrap.appendChild(img);
        card.appendChild(wrap);
        techGrid.appendChild(card);
      });
      techGrid.hidden = false;
    }
    const galleryAny =
      (discoverHead && !discoverHead.hidden) ||
      (galleryGrid && !galleryGrid.hidden) ||
      (techHead && !techHead.hidden) ||
      (techGrid && !techGrid.hidden);
    if (galleryAny) hide("gallery", false);

    // Certificates
    const certs = (Array.isArray(s.certificates) ? s.certificates : [])
      .map((c) => ({ title: decText(c && c.title), issuer: decText(c && c.issuer), image: safeImage(c && c.image) }))
      .filter((c) => c.title);
    if (certs.length && certGrid) {
      certs.forEach((c) => {
        const card = document.createElement("div");
        card.className = "cert-card";
        const ico = document.createElement("div");
        ico.className = "cert-ico";
        if (c.image) {
          const img = document.createElement("img");
          img.src = c.image;
          img.alt = "";
          img.loading = "lazy";
          ico.appendChild(img);
        } else {
          ico.textContent = "🏅";
        }
        card.appendChild(ico);
        const h4 = document.createElement("h4");
        h4.textContent = c.title;
        card.appendChild(h4);
        if (c.issuer) {
          const p = document.createElement("p");
          p.textContent = c.issuer;
          card.appendChild(p);
        }
        certGrid.appendChild(card);
      });
      hide("certifications", false);
    }

    // Confirmed patient reviews
    const reviews = (Array.isArray(s.reviews) ? s.reviews : [])
      .map((r) => {
        const rating = Math.round(Number(r && r.rating));
        return {
          name: decText(r && r.name),
          comment: decText(r && r.comment),
          rating: Number.isFinite(rating) ? Math.max(1, Math.min(5, rating)) : 0,
        };
      })
      .filter((r) => r.rating >= 1 && (r.name || r.comment));
    if (reviews.length && track) {
      const colors = ["#0f8a78", "#ff7a59", "#8e6fe0", "#4e9bd9", "#0c5c52", "#d95c3d"];
      reviews.forEach((r, i) => {
        const card = document.createElement("div");
        card.className = "t-card";
        const stars = document.createElement("div");
        stars.className = "t-stars";
        stars.textContent = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
        card.appendChild(stars);
        if (r.comment) {
          const p = document.createElement("p");
          p.textContent = "« " + r.comment + " »";
          card.appendChild(p);
        }
        if (r.name) {
          const who = document.createElement("div");
          who.className = "t-who";
          const av = document.createElement("div");
          av.className = "t-avatar";
          av.style.background = colors[i % colors.length];
          av.textContent = r.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
          who.appendChild(av);
          const info = document.createElement("div");
          const b = document.createElement("b");
          b.textContent = r.name;
          info.appendChild(b);
          who.appendChild(info);
          card.appendChild(who);
        }
        track.appendChild(card);
      });
      hide("testimonials", false);
    }

    // Location & map
    let locAny = false;
    const mapAddrText = byId("mapAddrText");
    if (addr && mapAddrText) {
      mapAddrText.textContent = addr;
      hide("mapAddr", false);
      locAny = true;
    }
    const mapHoursText = byId("mapHoursText");
    if (hoursText && mapHoursText) {
      mapHoursText.textContent = hoursText;
      hide("mapHours", false);
    }
    const mapEmergText = byId("mapEmergText");
    if (emergText && mapEmergText) {
      mapEmergText.textContent = emergText;
      hide("mapEmerg", false);
    }
    const mapPhoneLink = byId("mapPhoneLink");
    if (phone && mapPhoneLink) {
      mapPhoneLink.textContent = phone;
      mapPhoneLink.href = phoneHref;
      mapPhoneLink.hidden = false;
      hide("mapPhone", false);
      locAny = true;
    }
    if (mapLink && mapDirections) {
      mapDirections.href = mapLink;
      mapDirections.hidden = false;
      locAny = true;
    }
    if (embedUrl) {
      const mapFrame = byId("mapFrame");
      if (mapFrame) {
        mapFrame.src = embedUrl;
        mapFrame.hidden = false;
      }
      if (mapWrap) mapWrap.classList.toggle("single", false);
      locAny = true;
    } else if (mapWrap) {
      mapWrap.classList.toggle("single", true);
    }
    if (locAny) hide("location", false);

    // Footer contact / hours / map
    let contactAny = false;
    const footAddr = byId("footAddr");
    if (addr && footAddr) {
      footAddr.textContent = addr;
      hide("footAddrLi", false);
      contactAny = true;
    }
    const footPhone = byId("footPhone");
    if (phone && footPhone) {
      footPhone.textContent = phone;
      footPhone.href = phoneHref;
      footPhone.hidden = false;
      hide("footPhoneLi", false);
      contactAny = true;
    }
    const footEmail = byId("footEmail");
    if (email && footEmail) {
      footEmail.textContent = email;
      footEmail.href = "mailto:" + email;
      footEmail.hidden = false;
      hide("footEmailLi", false);
      contactAny = true;
    }
    if (contactAny) hide("footContactCol", false);
    hide("footHoursCol", false);
    const footHours = byId("footHours");
    if (hoursText && footHours) {
      footHours.textContent = hoursText;
      hide("footHoursLi", false);
    }
    const footEmerg = byId("footEmerg");
    if (emergText && footEmerg) {
      footEmerg.textContent = emergText;
      hide("footEmergLi", false);
    }
    if (embedUrl) {
      const footMapFrame = byId("footMapFrame");
      if (footMapFrame) {
        footMapFrame.src = embedUrl;
        footMapFrame.hidden = false;
        hide("footMap", false);
      }
    }

    // Social links (accept safe http/https only; hide empty/invalid)
    if (footSocial) {
      const links = s.social_links && typeof s.social_links === "object" ? s.social_links : {};
      let socialAny = false;
      SOCIAL_KEYS.forEach(([key, glyph, labelAr, labelEn]) => {
        const href = safeHttpUrl(links[key]);
        if (!href) return;
        const a = document.createElement("a");
        a.className = "social-btn";
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        const label = lang === "ar" ? labelAr : labelEn;
        a.setAttribute("aria-label", label);
        a.title = label;
        a.textContent = glyph;
        footSocial.appendChild(a);
        socialAny = true;
      });
      if (socialAny) footSocial.hidden = false;
    }

    // Floating WhatsApp button (https://wa.me/<digits> instead of #appointment)
    const waUrl = safeWhatsApp(s.whatsapp);
    if (waUrl && waBtn) {
      waBtn.href = waUrl;
      waBtn.hidden = false;
    }

    // Emergency banner (hide when neither admin emergency hours nor phone exist)
    if (emergText || phone) {
      const emgDesc = byId("emgDesc");
      if (emgDesc) emgDesc.textContent = emergText || t("emg_desc");
      if (phone && emgBtn) {
        emgBtn.textContent = (lang === "ar" ? "اتصل الآن: " : "Call now: ") + phone;
        emgBtn.href = phoneHref;
        emgBtn.hidden = false;
      }
      hide("emergencyBlock", false);
    }
  }

  if (doctorsState !== "loading") renderDoctors();
  if (s && refreshLiveStrip) refreshLiveStrip();
  refreshBookingNotice();
}
async function loadPublicSiteSettings() {
  if (publicSiteSettingsTried) return publicSiteSettings;
  publicSiteSettingsTried = true;
  let r = null;
  try { r = await clinicServer.settings(); } catch (e) {}
  if (r && r.ok && r.data && typeof r.data === "object") {
    publicSiteSettings = r.data;
  }
  applyPublicSiteSettings();
  return publicSiteSettings;
}

const form = document.getElementById("apptForm"),
  toast = document.getElementById("toast"),
  toastMsg = document.getElementById("toastMsg"),
  toastBid = document.getElementById("toastBid");

const BOOK_ERR = {
  ar: {
    offline: "الحجز الإلكتروني غير متاح حالياً. يرجى المحاولة لاحقاً أو التواصل مع العيادة هاتفياً.",
    limit: "لديك عدة مواعيد قادمة محجوزة بالفعل. يرجى الاتصال بالعيادة لتعديلها.",
    noslot: "لا توجد أوقات متاحة في الأيام القادمة. يرجى الاتصال بالعيادة.",
    fail: "حدث خطأ أثناء الحجز. يرجى المحاولة مرة أخرى.",
    rate: "تم إرسال عدة طلبات خلال وقت قصير. يرجى المحاولة بعد قليل أو الاتصال بالعيادة.",
    nodoctor: "الحجز الإلكتروني غير متاح حالياً. يرجى الاتصال بالعيادة.",
    name: "يرجى كتابة الاسم الكامل.",
    phone: "يرجى كتابة رقم جوال صحيح.",
  },
  en: {
    offline: "Online booking is currently unavailable. Please try again later or contact the clinic by phone.",
    limit: "You already have several upcoming appointments. Please call the clinic to change them.",
    noslot: "No available times in the coming days. Please call the clinic.",
    fail: "Something went wrong while booking. Please try again.",
    rate: "Too many requests in a short time. Please try again shortly or call the clinic.",
    nodoctor: "Online booking is currently unavailable. Please call the clinic.",
    name: "Please enter your full name.",
    phone: "Please enter a valid mobile number.",
  },
};
let bookingAvailable = true;
const bookingLang = () => (lang === "en" ? "en" : "ar");
function bookingErrText(code) {
  const table = BOOK_ERR[bookingLang()] || BOOK_ERR.ar;
  let msg = table[code] || table.offline;
  if ((code === "offline" || code === "nodoctor" || code === "fail") && sitePhone) {
    msg += (bookingLang() === "en" ? " Phone: " : " هاتف: ") + sitePhone;
  }
  return msg;
}
function refreshBookingNotice() {
  const notice = document.getElementById("bookingNotice");
  if (!notice) return;
  notice.hidden = bookingAvailable;
  notice.textContent = bookingAvailable ? "" : bookingErrText("offline");
}
function setBookingAvailability(ok) {
  bookingAvailable = !!ok;
  const btn = form && form.querySelector(".submit-btn");
  if (btn) btn.disabled = !bookingAvailable;
  refreshBookingNotice();
}

async function loadClinicDoctors() {
  let r = null;
  try { r = await clinicServer.doctors(); } catch (e) {}
  if (r && r.ok && Array.isArray(r.doctors)) {
    setBookingAvailability(true);
    // تخصصات اللوحة (خادم قديم بلا specialties: نشتقها من تخصصات الأطباء الفعّالين)
    const specs = Array.isArray(r.specialties) ? r.specialties : [...new Set(r.doctors.map((d) => d.specialty).filter(Boolean))].map((name) => ({ name }));
    deptsData = specs.filter((x) => x && String(x.name || "").trim()).map((x) => ({ id: x.id, name: String(x.name).trim(), nameEn: String(x.nameEn || "").trim() }));
    doctorsData = r.doctors.map(toDoctor); doctorsState = "ok";
    if (!publicSiteSettings) applySiteInfo(r.site);
    svcList = Array.isArray(r.services) && r.services.length ? buildPanelServices(r.services) : services; // لا خدمة معلَّمة: البطاقات الافتراضية
  } else { deptsData = []; doctorsData = []; doctorsState = "off"; svcList = services; if (!publicSiteSettings) applySiteInfo(null); setBookingAvailability(false); }
  renderServices();
  renderDepts();
  renderDoctors();
  buildDocChips();
}

let sending = false;
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (sending) return;
  const submitBtn = form.querySelector(".submit-btn");
  if (!bookingAvailable) {
    toastMsg.textContent = bookingErrText("offline");
    toastBid.textContent = "";
    toast.classList.add("show");
    setTimeout(() => {
      toast.classList.remove("show");
      toastMsg.textContent = t("toast_msg");
    }, 10000);
    return;
  }
  sending = true;
  if (submitBtn) submitBtn.disabled = true;
  const val = (id) => (document.getElementById(id) || {}).value || "";
  let r;
  try {
    r = await clinicServer.book({
      name: val("fname"),
      mobile: val("fphone"),
      deptAr: val("fdept"), // القيمة هي اسم تخصص اللوحة بالعربية في كل اللغات
      doctorAr: val("fdoctor"),
      date: val("fdate"),
      period: (form.querySelector('input[name="ftime"]:checked') || {}).value || "morning",
      note: val("fmsg"),
    });
  } catch (err) {
    r = { ok: false, error: "offline" };
  } finally {
    sending = false;
    if (submitBtn) submitBtn.disabled = !bookingAvailable;
  }
  const ok = !!(r && r.ok === true && r.ref != null);
  if (ok) {
    toastMsg.textContent = t("toast_msg");
    toastBid.textContent = (lang === "ar" ? "رمز الحجز: " : "Booking code: ") + r.ref + " · " + r.doctor + " · " + r.date + " " + r.time;
    form.reset();
    form.querySelectorAll(".fld").forEach((w) => w.classList.remove("valid", "invalid"));
  } else {
    const table = BOOK_ERR[bookingLang()] || BOOK_ERR.ar;
    const code = r && typeof r.error === "string" && table[r.error] ? r.error : "offline";
    toastMsg.textContent = bookingErrText(code);
    toastBid.textContent = "";
  }
  toast.classList.add("show");
  setTimeout(() => {
    toast.classList.remove("show");
    toastMsg.textContent = t("toast_msg");
  }, ok ? 40000 : 10000);
});
loadClinicDoctors();
loadPublicSiteSettings();

/* Mobile Sticky CTA */
const miniCta = document.getElementById("miniCta"),
  apptSection = document.getElementById("appointment");
window.addEventListener("scroll", () => {
  const y = window.scrollY,
    apptTop = apptSection.offsetTop;
  miniCta.classList.toggle("show", y > 600 && y < apptTop - 200);
});

/* Share Button */
document.getElementById("shareBtn").addEventListener("click", async () => {
  const url = location.href,
    shareIco = document.getElementById("shareIco");
  try {
    if (navigator.share) {
      await navigator.share({ title: document.title, url });
    } else {
      await navigator.clipboard.writeText(url);
      shareIco.textContent = "✅";
      setTimeout(() => (shareIco.textContent = "🔗"), 2000);
    }
  } catch (e) {}
});

/* ---------- Settings Panel: Colors & Bullets ---------- */
const DEFAULT_COLOR = "#0F8A78";
const palette = ["#0F8A78", "#E91E63", "#F5A623", "#2E86DE", "#8E6FE0"];
let mainColor = DEFAULT_COLOR,
  bulletsOn = false;

try {
  mainColor = localStorage.getItem("nabd_color") || DEFAULT_COLOR;
  bulletsOn = localStorage.getItem("nabd_bullets") === "1";
} catch (e) {}

function renderSwatches() {
  document.getElementById("colorSwatches").innerHTML = palette
    .map(
      (c) =>
        `<button class="color-dot${c.toLowerCase() === mainColor.toLowerCase() ? " active" : ""}" style="background:${c}" data-c="${c}"></button>`,
    )
    .join("");
  document
    .querySelectorAll(".color-dot")
    .forEach((el) =>
      el.addEventListener("click", () => setColor(el.dataset.c)),
    );
}

function setColor(c) {
  mainColor = c;
  root.style.setProperty("--teal", c);
  // derived shades so CTAs / gradients follow the chosen color
  root.style.setProperty("--teal-d", "color-mix(in srgb, " + c + " 65%, black)");
  root.style.setProperty("--teal-l", "color-mix(in srgb, " + c + " 12%, white)");
  root.style.setProperty("--coral-btn", c);
  root.style.setProperty("--coral-btn-d", "color-mix(in srgb, " + c + " 78%, black)");
  document
    .querySelectorAll(".color-dot")
    .forEach((el) =>
      el.classList.toggle(
        "active",
        el.dataset.c.toLowerCase() === c.toLowerCase(),
      ),
    );
  renderServices();
  try {
    localStorage.setItem("nabd_color", c);
  } catch (e) {}
}

function setBullets(on) {
  bulletsOn = on;
  document.body.classList.toggle("bullets-on", on);
  document.getElementById("bulletsOn").classList.toggle("active", on);
  document.getElementById("bulletsOff").classList.toggle("active", !on);
  try {
    localStorage.setItem("nabd_bullets", on ? "1" : "0");
  } catch (e) {}
}

document
  .getElementById("bulletsOn")
  .addEventListener("click", () => setBullets(true));
document
  .getElementById("bulletsOff")
  .addEventListener("click", () => setBullets(false));
document.getElementById("resetBtn").addEventListener("click", () => {
  setColor(DEFAULT_COLOR);
  setBullets(false);
  renderSwatches();
});
document
  .getElementById("settingsBtn")
  .addEventListener("click", () =>
    document.getElementById("settingsPanel").classList.toggle("open"),
  );

document.addEventListener("click", (e) => {
  const p = document.getElementById("settingsPanel"),
    b = document.getElementById("settingsBtn");
  if (p.classList.contains("open") && !p.contains(e.target) && !b.contains(e.target)) {
    p.classList.remove("open");
  }
});

renderSwatches();
setColor(mainColor);
setBullets(bulletsOn);

/* ===== NEW FEATURES ===== */
const $ = (id) => document.getElementById(id);
const dirS = () => (root.dir === "rtl" ? 1 : -1);
const imgTag = (id, w = 800) => `<img src="https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70" alt="" loading="lazy" onerror="this.remove()">`;
// صور مؤقتة: استبدل المعرّفات بصور عيادتك الحقيقية
const DIMG = ["1559839734-2b71ea197ec2","1622253692010-333f2da6031d","1594824476967-48c8b964273f","1612349317150-e413f6a5b16d","1582750433449-648ed127bb54"];
function bookWith(dept, doc) { presetDept(dept); if (doc && [...$("fdoctor").options].some((o) => o.value === doc)) $("fdoctor").value = doc; $("appointment").scrollIntoView({ behavior: "smooth" }); }

/* Symptom checker */
const SYM = [["🦷","ألم في الأسنان","طب الأسنان",""],["💓","خفقان في القلب","القلب والأوعية الدموية",""],["🌡️","ارتفاع حرارة طفل","طب الأطفال",""],["🦴","ألم مفاصل","العظام والمفاصل",""],["🫁","ألم أو ضغط شديد في الصدر","الطوارئ","د. هبة طوقان"]];
const SEV = ["خفيف","متوسط","شديد أو مفاجئ"];
let symPick = 0;
function symStep(n, sev) {
  $("symBar").style.width = [34, 67, 100][n] + "%";
  const b = $("symBody");
  if (n === 0) b.innerHTML = `<h3>اختر ما يصفك</h3><div class="sym-grid">${SYM.map((s, i) => `<button class="sym-card" data-i="${i}"><span>${s[0]}</span>${s[1]}</button>`).join("")}</div>`;
  if (n === 1) b.innerHTML = `<h3>ما شدّة الأعراض؟</h3><div class="sym-grid">${SEV.map((s, i) => `<button class="sym-card" data-s="${i}">${s}</button>`).join("")}</div>`;
  if (n === 2) {
    const s = SYM[symPick], urgent = sev === 2 || symPick === 4;
    b.innerHTML = `<div class="sym-res ${urgent ? "urgent" : ""}">${urgent ? `<p>🚨 أعراضك قد تحتاج رعاية عاجلة. اتصل بالطوارئ فورًا أو توجّه لأقرب مستشفى.</p><span class="btn btn-solid" aria-disabled="true">رقم الطوارئ غير منشور بعد</span>` : ""}<h3>القسم المقترح: ${s[2]}</h3>${s[3] ? `<p>الطبيب المقترح: <b>${s[3]}</b></p>` : ""}<div><button class="btn btn-solid" data-book="1">احجز الآن</button> <button class="btn btn-ghost" data-r="1">ابدأ من جديد</button></div><small>إرشاد عام وليس تشخيصًا طبيًا.</small></div>`;
  }
}
$("symBody").addEventListener("click", (e) => {
  const c = e.target.closest("[data-i],[data-s],[data-book],[data-r]");
  if (!c) return;
  if (c.dataset.i) { symPick = +c.dataset.i; symStep(1); }
  else if (c.dataset.s) symStep(2, +c.dataset.s);
  else if (c.dataset.book) bookWith(SYM[symPick][2], SYM[symPick][3]);
  else symStep(0);
});
symStep(0);

/* Tech spotlight (photos come from admin settings; hover glow only) */
$("techGrid").addEventListener("mousemove", (e) => {
  const c = e.target.closest(".tech-card");
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty("--mx", e.clientX - r.left + "px");
  c.style.setProperty("--my", e.clientY - r.top + "px");
});

/* BMI */
$("bmiBtn").addEventListener("click", () => {
  const w = +$("bw").value, h = +$("bh").value / 100;
  if (!w || !h) return;
  const b = w / (h * h);
  const [cat, col, tip] = b < 18.5 ? ["نحافة", "#4E9BD9", "قد تحتاج لزيادة صحية في السعرات؛ استشر طبيب تغذية."] : b < 25 ? ["وزن صحي", "#2fb67c", "ممتاز! حافظ على غذاء متوازن ونشاط منتظم."] : b < 30 ? ["وزن زائد", "#F5A623", "المشي 30 دقيقة يوميًا وتقليل السكريات يساعدان كثيرًا."] : ["سمنة", "#e8622c", "ننصحك بحجز استشارة لوضع خطة آمنة لك."];
  const g = $("bmiGauge");
  g.style.setProperty("--gc", col);
  g.style.setProperty("--gp", Math.min(b / 40, 1) * 360 + "deg");
  $("bmiVal").textContent = b.toFixed(1);
  $("bmiCat").textContent = cat;
  $("bmiTip").textContent = tip + " (مؤشر عام، لا يغني عن الفحص الطبي).";
});

/* Blog */
const POSTS = [["1505751172876-fa1923c5c528","د. عمر الشريف","كيف تحافظ على صحة قلبك في الشتاء؟","البرد يرفع الضغط على القلب؛ إليك خطوات بسيطة.",["البرد يضيّق الأوعية الدموية ويرفع ضغط الدم، لذا يحتاج القلب لجهد أكبر.","دفّئ جسمك بطبقات، واستمر بنشاط خفيف كالمشي، وقلّل الملح والدهون المشبعة.","راجع الطبيب فورًا عند ألم الصدر أو ضيق النفس المفاجئ."]],["1490645935967-10de6ba17061","د. ليان حمدان","غذاء متوازن: أساس المناعة","ما تأكله يوميًا يصنع الفرق في مناعتك.",["نوّع الخضار والفواكه الملونة وأضف البروتين والحبوب الكاملة.","اشرب الماء بانتظام ونم 7–8 ساعات؛ فالنوم جزء من المناعة.","قلّل المشروبات المحلاة والوجبات السريعة قدر الإمكان."]],["1581056771107-24ca5f033842","د. رنا يوسف","متى تقلق من حرارة طفلك؟","كيف تتعامل مع الحمى وما علامات الخطر.",["الحمى غالبًا استجابة طبيعية للعدوى؛ راقب سلوك الطفل وشربه للسوائل.","اطلب الطبيب فورًا إذا كان الرضيع أقل من 3 أشهر، أو ظهر خمول شديد أو طفح أو صعوبة تنفس.","لا تعطِ أي دواء دون استشارة الطبيب أو الصيدلي حسب العمر والوزن."]]];
$("blogGrid").innerHTML = POSTS.map((p, i) => `<article class="blog-card" data-p="${i}"><div class="blog-img">${imgTag(p[0], 600)}</div><div class="blog-body"><small>✍️ ${p[1]}</small><h3>${p[2]}</h3><p>${p[3]}</p><span>اقرأ المزيد ←</span></div></article>`).join("");
$("blogGrid").addEventListener("click", (e) => {
  const c = e.target.closest("[data-p]");
  if (!c) return;
  const p = POSTS[+c.dataset.p];
  const mins = Math.max(1, Math.ceil(p[4].join(" ").split(/\s+/).length / 180)),
    minsTxt = mins === 1 ? "دقيقة واحدة" : mins === 2 ? "دقيقتان" : mins + " دقائق";
  $("modalContent").innerHTML = `<button class="modal-close" id="modalClose">✕</button><div class="read-bar" role="progressbar" aria-label="تقدم القراءة"><i id="readFill"></i></div><h3>${p[2]}</h3><small>✍️ ${p[1]} · ⏱️ ${minsTxt} للقراءة</small><div style="margin:14px 0">${p[4].map((x) => `<p>${x}</p>`).join("")}</div><a href="#appointment" class="btn btn-solid" id="postBook" style="width:100%;justify-content:center">احجز استشارة</a>`;
  $("serviceModal").classList.add("open");
  $("modalClose").onclick = closeModal;
  $("postBook").onclick = closeModal;
  const box = $("modalContent"),
    fill = $("readFill"),
    upd = () => {
      const max = box.scrollHeight - box.clientHeight;
      fill.style.width = (max > 4 ? Math.min(100, (box.scrollTop / max) * 100) : 100) + "%";
    };
  box.scrollTop = 0;
  box.onscroll = upd;
  requestAnimationFrame(upd);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModal(); $("chat").classList.remove("open"); } });
document.addEventListener("click", (e) => { const f = e.target.closest(".flip-card") || (e.target.closest(".doc-book-btn") ? null : e.target.closest(".doc-card")); if (f) f.classList.toggle("flipped"); });

/* AI chat */
const chatLog = [];
function addMsg(t, who) {
  const d = document.createElement("div");
  d.className = "msg " + who;
  d.textContent = t;
  $("chatMsgs").appendChild(d);
  $("chatMsgs").scrollTop = 1e9;
  return d;
}
function localReply(q) {
  if (lang !== "ar") return "Thanks for reaching out! Tell me how you feel or which department you need, or book through the form below. In an emergency, call us immediately.";
  if (/طوارئ|صدر|تنفس|نزيف|إغماء/.test(q)) return "هذه أعراض قد تكون عاجلة، يرجى الاتصال بالطوارئ فورًا.";
  if (/سن|أسنان|اسنان/.test(q)) return "قسم طب الأسنان يخدمك؛ يمكنك الحجز من نموذج الموقع.";
  if (/طفل|أطفال|حرارة/.test(q)) return "قسم طب الأطفال مناسب لك، ويمكنك الحجز من نموذج الموقع.";
  if (/قلب|خفقان/.test(q)) return "ننصحك بقسم القلب، احجز من النموذج أسفل الصفحة.";
  if (/مفصل|عظم|ركبة/.test(q)) return "قسم العظام والمفاصل مناسب، يمكنك الحجز من نموذج الموقع.";
  if (/سعر|كم|تكلفة/.test(q)) return "الأسعار تُعرض عند اختيار الخدمة من قسم الخدمات، ويمكنك التأكد من فريق الاستقبال عند الحجز.";
  return "يسعدني مساعدتك! أخبرني بما تشعر به أو بالقسم الذي تبحث عنه، أو احجز موعدك من النموذج أسفل الصفحة.";
}
async function askAI(q) {
  addMsg(q, "me");
  chatLog.push({ role: "user", content: q });
  const w = addMsg("…", "bot typing");
  let a = localReply(q);
  // اختياري: اضبط window.NABD_CHAT_API على خادم دردشة حقيقي. بدون ذلك يعمل الرد المحلي
  // ولا تُرسَل طلبات إلى /api/chat غير الموجود في nabd-backend (كان يسبّب خطأ 404 في الكونسول).
  const chatApi = typeof window !== "undefined" ? window.NABD_CHAT_API : "";
  if (chatApi) {
    try {
      const r = await fetch(chatApi, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang, messages: chatLog.slice(-10) }) });
      if (r.ok) a = (await r.json()).reply || a;
      else if (r.status === 429) a = lang === "ar" ? "الطلبات كثيرة الآن، حاول بعد قليل أو استخدم نموذج الحجز." : "Too many requests right now; please try again shortly or use the booking form.";
      else if (r.status === 403) a = lang === "ar" ? "المساعد الذكي غير متاح حاليًا، يمكنك استخدام نموذج الحجز أو الاتصال بالعيادة." : "The AI assistant isn't available right now; please use the booking form or call the clinic.";
    } catch (e) {}
  }
  w.classList.remove("typing");
  w.textContent = a;
  chatLog.push({ role: "assistant", content: a });
}
addMsg("أهلًا بك 👋 أنا مساعد نبض. اسألني عن الأقسام أو الأعراض أو الحجز. (لا أقدّم تشخيصًا طبيًا)", "bot");
$("chatBtn").addEventListener("click", () => { $("chat").classList.toggle("open"); $("chatIn").focus(); });
$("chatClose").addEventListener("click", () => $("chat").classList.remove("open"));
$("chatForm").addEventListener("submit", (e) => { e.preventDefault(); const v = $("chatIn").value.trim(); if (v) { $("chatIn").value = ""; askAI(v); } });

/* Carousel arrows follow direction */
const ENS = [["اطلب الطبيب فورًا إذا كان الرضيع أقل من 3 أشهر، أو ظهر خمول شديد أو طفح أو صعوبة تنفس.", "Call a doctor right away if the infant is under 3 months, or if there is extreme lethargy, rash or breathing difficulty."], ["🚨 أعراضك قد تحتاج رعاية عاجلة. اتصل بالطوارئ فورًا أو توجّه لأقرب مستشفى.", "🚨 Your symptoms may need urgent care. Call emergency now or go to the nearest hospital."], ["دفّئ جسمك بطبقات، واستمر بنشاط خفيف كالمشي، وقلّل الملح والدهون المشبعة.", "Dress in layers, keep up light activity like walking, and cut salt and saturated fat."], ["البرد يضيّق الأوعية الدموية ويرفع ضغط الدم، لذا يحتاج القلب لجهد أكبر.", "Cold narrows blood vessels and raises blood pressure, so the heart works harder."], ["الحمى غالبًا استجابة طبيعية للعدوى؛ راقب سلوك الطفل وشربه للسوائل.", "Fever is often a normal response to infection; watch your child's behavior and fluid intake."], ["جدول عام استرشادي؛ الجدول الرسمي يحدده طبيب الأطفال ووزارة الصحة.", "General guide only; the official schedule is set by your pediatrician and the Ministry of Health."], ["أداة إرشادية سريعة ترشّح لك القسم المناسب — وليست تشخيصًا طبيًا.", "A quick guide that suggests the right department — not a medical diagnosis."], ["لا تعطِ أي دواء دون استشارة الطبيب أو الصيدلي حسب العمر والوزن.", "Don't give any medicine without asking a doctor or pharmacist, based on age and weight."], ["نوّع الخضار والفواكه الملونة وأضف البروتين والحبوب الكاملة.", "Vary colorful vegetables and fruit, and add protein and whole grains."], ["اشرب الماء بانتظام ونم 7–8 ساعات؛ فالنوم جزء من المناعة.", "Drink water regularly and sleep 7–8 hours; sleep is part of immunity."], ["المشي 30 دقيقة يوميًا وتقليل السكريات يساعدان كثيرًا.", "Walking 30 minutes daily and cutting sugars help a lot."], ["راجع الطبيب فورًا عند ألم الصدر أو ضيق النفس المفاجئ.", "See a doctor immediately for chest pain or sudden shortness of breath."], ["قلّل المشروبات المحلاة والوجبات السريعة قدر الإمكان.", "Limit sugary drinks and fast food as much as possible."], ["قد تحتاج لزيادة صحية في السعرات؛ استشر طبيب تغذية.", "You may need a healthy calorie increase; consult a nutritionist."], ["أدخل وزنك وطولك لتحصل على نتيجة ونصيحة فورية.", "Enter your weight and height for an instant result and tip."], ["البرد يرفع الضغط على القلب؛ إليك خطوات بسيطة.", "Cold puts extra strain on the heart; here are simple steps."], ["اضغط على أي مقال لقراءته دون مغادرة الصفحة.", "Click any article to read it without leaving the page."], ["صور دقيقة للأنسجة والمفاصل دون إشعاع مؤين.", "Detailed images of tissue and joints with no ionizing radiation."], ["مرّر المؤشر فوق البطاقات لتكتشف أجهزتنا.", "Hover over the cards to discover our devices."], ["ممتاز! حافظ على غذاء متوازن ونشاط منتظم.", "Great! Keep a balanced diet and regular activity."], ["متابعة الحمل وفحص الأعضاء بوضوح عالٍ.", "Pregnancy monitoring and organ scans in high clarity."], ["ما تأكله يوميًا يصنع الفرق في مناعتك.", "What you eat daily makes a difference to your immunity."], ["كيف تتعامل مع الحمى وما علامات الخطر.", "How to handle fever and which signs are dangerous."], ["ننصحك بحجز استشارة لوضع خطة آمنة لك.", "We recommend booking a consultation for a safe plan."], [" (مؤشر عام، لا يغني عن الفحص الطبي).", ". (General index; not a substitute for a medical exam)."], ["كيف تحافظ على صحة قلبك في الشتاء؟", "How to keep your heart healthy in winter?"], ["علاج البشرة والشعر بدقة وأمان.", "Skin and hair treatment with precision and safety."], ["إرشاد عام وليس تشخيصًا طبيًا.", "General guidance, not a medical diagnosis."], ["نتائج فورية لتقييم صحة القلب.", "Instant results to assess heart health."], ["غذاء متوازن: أساس المناعة", "Balanced nutrition: the base of immunity"], ["تقنيات تمنحك تشخيصًا أدق", "Technology for a more accurate diagnosis"], ["ألم أو ضغط شديد في الصدر", "Severe chest pain or pressure"], ["المدونة والنصائح الطبية", "Health Tips & Articles"], ["متى تقلق من حرارة طفلك؟", "When should you worry about your child's fever?"], ["أحدث الأجهزة والتقنيات", "Latest Devices & Technology"], ["القلب والأوعية الدموية", "Cardiology"], ["حاسبة مواعيد التطعيمات", "Vaccination Schedule Calculator"], ["إيكو وتخطيط قلب رقمي", "Digital Echo & ECG"], ["احسب مؤشر كتلة جسمك", "Calculate your BMI"], ["سونار ثلاثي الأبعاد", "3D Ultrasound"], ["فحص الأعراض السريع", "Quick Symptom Checker"], ["نصائح من أطباء نبض", "Advice from Nabd doctors"], ["ستظهر النصيحة هنا.", "Your tip will appear here."], ["بماذا تشعر اليوم؟", "How do you feel today?"], ["حاسبات صحية سريعة", "Quick Health Calculators"], ["تاريخ ميلاد الطفل", "Child's date of birth"], ["🤖 مساعد نبض الذكي", "🤖 Nabd AI Assistant"], ["ما شدّة الأعراض؟", "How severe are the symptoms?"], ["ارتفاع حرارة طفل", "Child's fever"], ["الطبيب المقترح: ", "Suggested doctor: "], ["ليزر طبي وتجميلي", "Medical & Cosmetic Laser"], ["القسم المقترح: ", "Suggested department: "], ["العظام والمفاصل", "Orthopedics"], ["ألم في الأسنان", "Toothache"], ["خفقان في القلب", "Heart palpitations"], ["احسب المواعيد", "Calculate dates"], ["شديد أو مفاجئ", "Severe or sudden"], ["رقم الطوارئ غير منشور بعد", "Emergency number not published yet"], ["د. عمر الشريف", "Dr. Omar Al-Sharif"], ["د. ليان حمدان", "Dr. Layan Hamdan"], ["رنين مغناطيسي", "MRI Scanner"], ["اقرأ المزيد ←", "Read more →"], ["أدخل بياناتك", "Enter your data"], ["اختر ما يصفك", "Choose what describes you"], ["ابدأ من جديد", "Start over"], ["د. كريم عادل", "Dr. Karim Adel"], ["د. هبة طوقان", "Dr. Heba Touqan"], ["احجز استشارة", "Book a consultation"], ["فحص الأعراض", "Symptom Check"], ["د. رنا يوسف", "Dr. Rana Yousef"], ["الوزن (كغ)", "Weight (kg)"], ["الطول (سم)", "Height (cm)"], ["طب الأسنان", "Dentistry"], ["طب الأطفال", "Pediatrics"], ["ألم مفاصل", "Joint pain"], ["احجز الآن", "Book now"], ["وزن زائد", "Overweight"], ["الطوارئ", "Emergency"], ["وزن صحي", "Healthy weight"], ["متوسط", "Moderate"], ["نحافة", "Underweight"], ["إرسال", "Send"], ["احسب", "Calculate"], ["خفيف", "Mild"], ["سمنة", "Obesity"]];
function trNew() {
  // Admin-driven nodes are localized directly by applyPublicSiteSettings(); never run them
  // through the demo ENS replacements or their text could be corrupted.
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && n.parentElement.closest("script,style,.chat-msgs,[data-admin]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  let n;
  while ((n = w.nextNode())) {
    if (lang === "ar") { if (n._a !== undefined) { n.nodeValue = n._a; n._a = undefined; } continue; }
    const o = n._a !== undefined ? n._a : n.nodeValue;
    let s = o;
    ENS.forEach(([a, e]) => { s = s.split(a).join(e); });
    if (s !== o) { if (n._a === undefined) n._a = o; if (n.nodeValue !== s) n.nodeValue = s; }
  }
}
new MutationObserver(trNew).observe(document.body, { childList: true, subtree: true, characterData: true });

/* Vaccination calculator (جدول عام استرشادي) */
const VAC = [[0,["عند الولادة","At birth"],["التهاب الكبد B (جرعة 1) + BCG","Hepatitis B (dose 1) + BCG"]],[2,["عمر شهرين","Age 2 months"],["اللقاح السداسي + المكورات الرئوية + الروتا (جرعة 1)","Hexavalent + pneumococcal + rotavirus (dose 1)"]],[4,["عمر 4 أشهر","Age 4 months"],["السداسي + المكورات + الروتا (جرعة 2)","Hexavalent + pneumococcal + rotavirus (dose 2)"]],[6,["عمر 6 أشهر","Age 6 months"],["السداسي + المكورات (جرعة 3)","Hexavalent + pneumococcal (dose 3)"]],[12,["عمر سنة","Age 12 months"],["الحصبة والنكاف والحصبة الألمانية + جدري الماء","MMR + chickenpox"]],[18,["عمر 18 شهرًا","Age 18 months"],["الجرعات المعززة","Booster doses"]]];
function vacRender() {
  const v = $("vdob").value, ul = $("vacList"), L = lang === "ar" ? 0 : 1;
  if (!v) { ul.innerHTML = ""; return; }
  const dob = new Date(v), now = new Date();
  let next = true;
  ul.innerHTML = VAC.map((x) => {
    const d = new Date(dob); d.setMonth(d.getMonth() + x[0]);
    const past = d < now, cur = !past && next; if (cur) next = false;
    const st = past ? ["مضى الموعد — راجع سجل التطعيم","Date passed — check vaccine record"][L] : cur ? ["الموعد القادم","Next due"][L] : "";
    return `<li class="${past ? "past" : cur ? "next" : ""}"><b>${x[1][L]}</b><span>${d.toLocaleDateString(L ? "en-GB" : "ar")}</span><em>${x[2][L]}</em>${st ? `<small>${st}</small>` : ""}</li>`;
  }).join("");
}
$("vacBtn").addEventListener("click", vacRender);

/* Mobile menu */
const navL = document.querySelector(".nav-links");
$("burger").addEventListener("click", () => { const o = navL.classList.toggle("open"); $("burger").setAttribute("aria-expanded", o); $("burger").textContent = o ? "✕" : "☰"; });
navL.addEventListener("click", (e) => { if (e.target.closest("a")) { navL.classList.remove("open"); $("burger").textContent = "☰"; } });

const _al = applyLang;
applyLang = function (l) {
  _al(l);
  if ($("cPrev")) $("cPrev").textContent = l === "ar" ? "›" : "‹";
  if ($("cNext")) $("cNext").textContent = l === "ar" ? "‹" : "›";
  $("chatIn").placeholder = l === "ar" ? "اكتب سؤالك..." : "Type your question...";
  const f = document.querySelector(".chat-msgs .msg.bot");
  if (f && !chatLog.length) f.textContent = l === "ar" ? "أهلًا بك 👋 أنا مساعد نبض. اسألني عن الأقسام أو الأعراض أو الحجز. (لا أقدّم تشخيصًا طبيًا)" : "Hi 👋 I'm the Nabd assistant. Ask me about departments, symptoms or booking. (I don't give medical diagnoses)";
  vacRender(); buildDocChips(); trNew();
};

/* Gauge count-up */
const gNum = document.querySelector(".gauge-inner b");
// No verified satisfaction figure yet (demo content): show a placeholder
// instead of counting up to an invented percentage.
if (gNum) gNum.textContent = "--";

/* ===== v3: hero photo, filter, bio, before/after, parallax, loader ===== */
document.querySelector(".hero-photo").innerHTML = imgTag("1559839734-2b71ea197ec2", 1000);
ENS.push(["الكل","All"],["قبل وبعد","Before & After"],["أمثلة تجريبية — تُستبدل بنتائج موثقة وبموافقة المرضى قبل الإطلاق","Demo examples — replaced with verified results and patient consent before launch"],["اسحب الشريط لمقارنة الحالة قبل العلاج وبعده.","Drag the slider to compare before and after treatment."]);
ENS.sort((a, b) => b[0].length - a[0].length);
let docFilter = "all";
function buildDocChips() {
  const l = lang === "ar" ? 0 : 1, sp = [...new Set(doctorsData.map((d) => d.s[0]).filter(Boolean))];
  $("docFilter").innerHTML = [["all", lang === "ar" ? "الكل" : "All"]].concat(sp.map((s) => [s, doctorsData.find((d) => d.s[0] === s).s[l]])).map((x) => `<button class="chip-f${x[0] === docFilter ? " active" : ""}" data-f="${escH(x[0])}">${escH(x[1])}</button>`).join("");
  applyDocFilter();
}
function applyDocFilter() { document.querySelectorAll(".doc-card").forEach((el, i) => { el.hidden = docFilter !== "all" && doctorsData[i].s[0] !== docFilter; }); }
$("docFilter").addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (b) { docFilter = b.dataset.f; buildDocChips(); } });
document.addEventListener("click", (e) => {
  const b = e.target.closest(".doc-bio-btn");
  if (!b) return;
  e.stopPropagation();
  const d = doctorsData[+b.dataset.b], l = lang === "ar" ? 0 : 1;
  const face = d.photo ? `<img class="modal-photo" src="${d.photo}" alt="${escH(d.n[l])}">` : `<div class="modal-ico" style="background:${d.c}">${l ? d.en : d.i}</div>`;
  const about = d.bio[l] ? `<p class="doc-bio">${escH(d.bio[l])}</p>` : `<p>${l ? "Works in " + escH(d.s[1]) + " at Nabd clinic." : "يعمل في تخصص " + escH(d.s[0]) + " في عيادة نبض."}</p>`;
  $("modalContent").innerHTML = `<button class="modal-close" id="modalClose">✕</button>${face}<h3>${escH(d.n[l])}</h3><p style="margin-bottom:8px"><b>${escH(d.s[l])}</b></p>${about}<p>🕘 ${l ? "Available " : "متاح: "}${escH(workText(l ? 1 : 0).replace(/^(Sat–Thu|السبت–الخميس):\s*/, (m, d) => d + " "))}</p><a href="#appointment" class="btn btn-solid" id="bioBook" style="width:100%;justify-content:center">${l ? "Book with this doctor" : "احجز مع هذا الطبيب"}</a>`;
  $("serviceModal").classList.add("open");
  $("modalClose").onclick = closeModal;
  $("bioBook").onclick = () => { pickDoctor(d); closeModal(); };
});
/* Before/After: يظهر القسم فقط عند وجود حالات حقيقية في BA (أو للمعاينة: أضف #ba-demo للرابط) */
// مثال: ["تبييض الأسنان","طب الأسنان","images/before1.jpg","images/after1.jpg"]
const BA = [];
const BA_DEMO = [["نموذج توضيحي — الأسنان","طب الأسنان","demo:#b9c3c1","demo:#0F8A78"],["نموذج توضيحي — الجلدية","الجلدية","demo:#c9b8ad","demo:#FF7A59"]];
function renderBA() {
  const list = BA.length ? BA : location.hash === "#ba-demo" ? BA_DEMO : [];
  $("beforeafter").hidden = !list.length;
  const img = (s) => (s.startsWith("demo:") ? `<div class="ba-ph" style="background:${s.slice(5)}"></div>` : `<img src="${s}" alt="">`);
  $("baGrid").innerHTML = list.map((x) => `<div class="ba-card"><div class="ba" style="--p:50%"><div class="ba-after">${img(x[3])}</div><div class="ba-before">${img(x[2])}</div><span class="ba-tag t1">قبل</span><span class="ba-tag t2">بعد</span><i class="ba-line"></i><input class="ba-range" type="range" min="0" max="100" value="50" aria-label="مقارنة قبل وبعد"></div><h4>${x[0]}</h4><small>${x[1]}</small></div>`).join("");
}
$("baGrid").addEventListener("input", (e) => { if (e.target.classList.contains("ba-range")) e.target.closest(".ba").style.setProperty("--p", e.target.value + "%"); });
addEventListener("hashchange", renderBA); renderBA();
ENS.push(["قبل","Before"],["بعد","After"]); ENS.sort((a, b) => b[0].length - a[0].length);
/* Parallax خفيف */
(function () { const f = () => document.querySelectorAll(".gallery-tile img,.blog-img img,.hero-photo img").forEach((im) => { const r = im.parentElement.getBoundingClientRect(); im.style.objectPosition = `50% ${Math.max(0, Math.min(100, 50 + ((r.top + r.height / 2 - innerHeight / 2) / innerHeight) * 36))}%`; }); addEventListener("scroll", () => requestAnimationFrame(f), { passive: true }); f(); })();
/* Loader */
onReady(() => setTimeout(() => { const L = $("loader"); if (L) { L.classList.add("done"); setTimeout(() => L.remove(), 600); } }, 900));

/* Initialization */

applyTheme(theme);
applyLang(lang);

/* =====================================================
   Enhancements v2 — spotlight / scroll-spy / parallax / reveal
   ===================================================== */
(function () {
  const RM = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* أنواع الظهور (reveal) */
  document
    .querySelectorAll(".hero-grid>.reveal, .about-grid>.reveal, .why>.reveal")
    .forEach((el, i) => (el.dataset.rv = el.parentElement.children[0] === el ? "start" : "end"));
  document
    .querySelectorAll(".appt.reveal, .emergency.reveal, .map-wrap.reveal, .calc.reveal, .sym.reveal")
    .forEach((el) => (el.dataset.rv = "scale"));

  if (RM) return;

  /* Spotlight على الكروت */
  const SPOT = ".doc-card,.cert-card,.blog-card";
  document.addEventListener("mousemove", (e) => {
    const c = e.target.closest && e.target.closest(SPOT);
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", e.clientX - r.left + "px");
    c.style.setProperty("--my", e.clientY - r.top + "px");
  });

  /* Parallax للهيرو */
  const hvis = document.getElementById("heroVisual");
  let ticking = false;
  if (hvis) {
    window.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          hvis.style.setProperty("--p", Math.min(window.scrollY, 900));
          ticking = false;
        });
      },
      { passive: true },
    );
  }
})();

/* Scroll-spy: تمييز القسم الحالي في القائمة */
(function () {
  const links = [...document.querySelectorAll(".nav-links a[href^='#']")];
  const map = new Map();
  links.forEach((a) => {
    const s = document.querySelector(a.getAttribute("href"));
    if (s) map.set(s, a);
  });
  if (!map.size) return;
  const spy = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((l) => l.classList.remove("active"));
        map.get(e.target).classList.add("active");
      }),
    { rootMargin: "-45% 0px -50% 0px" },
  );
  map.forEach((_, s) => spy.observe(s));
})();

/* =====================================================
   عدّاد "مرضى اليوم" + "أقرب موعد متاح"
   ملاحظة: القيم هنا محاكاة (ثابتة حسب التاريخ والساعة).
   لربطها ببيانات حقيقية استبدل getLive() بطلب من السيرفر.
   ===================================================== */
(function () {
  // ساعات العمل: من إعدادات اللوحة (siteWork)، السبت–الخميس، الجمعة مغلق
  const T = {
    ar: { pat: "مرضى اليوم", slot: "أقرب موعد متاح", book: "احجز الآن", today: "اليوم", tmr: "غدًا", am: "ص", pm: "م", days: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] },
    en: { pat: "Patients today", slot: "Next available slot", book: "Book now", today: "Today", tmr: "Tomorrow", am: "AM", pm: "PM", days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] },
  };
  const rnd = (n) => ((n * 9301 + 49297) % 233280) / 233280;
  const seedOf = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const isOpenDay = (d) => d.getDay() !== 5;

  function getLive(now) {
    // --- مرضى اليوم ---
    let patients = 0, open = false;
    if (isOpenDay(now)) {
      const h = now.getHours() + now.getMinutes() / 60,
        total = 30 + Math.floor(rnd(seedOf(now)) * 26),
        prog = Math.min(1, Math.max(0, (h - siteWork.open) / (siteWork.close - siteWork.open)));
      patients = Math.round(total * prog);
      open = h >= siteWork.open && h < siteWork.close;
    }
    // --- أقرب موعد ---
    const start = new Date(now.getTime() + 30 * 60000);
    start.setMinutes(start.getMinutes() <= 30 ? (start.getMinutes() === 0 ? 0 : 30) : 60, 0, 0);
    let slot = null;
    for (let off = 0; off < 8 && !slot; off++) {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + off);
      if (!isOpenDay(day)) continue;
      for (let m = siteWork.open * 60; m <= siteWork.close * 60 - 30; m += 30) {
        const c = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, m);
        if (c < start) continue;
        if (rnd(seedOf(day) * 100 + m / 30) < 0.35) continue; // محجوز
        slot = { date: c, off: Math.round((new Date(c.getFullYear(), c.getMonth(), c.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5) };
        break;
      }
    }
    return { patients, open, slot };
  }

  const el = (id) => document.getElementById(id);
  const fmt = (d, t) => {
    const h = d.getHours(), mm = String(d.getMinutes()).padStart(2, "0");
    return (h % 12 || 12) + ":" + mm + " " + (h < 12 ? t.am : t.pm);
  };

  let lastP = null;
  function renderLive() {
    if (!el("liveStrip")) return;
    const t = T[lang] || T.ar, now = new Date(), d = getLive(now);
    el("lsPatientsLbl").textContent = t.pat;
    el("lsSlotLbl").textContent = t.slot;
    el("lsBook").textContent = t.book;
    el("lsDot").classList.toggle("off", !d.open);
    const pe = el("lsPatients");
    pe.textContent = d.patients;
    if (lastP !== null && lastP !== d.patients) {
      pe.classList.remove("bump");
      void pe.offsetWidth;
      pe.classList.add("bump");
    }
    lastP = d.patients;
    if (d.slot) {
      const s = d.slot, dayTxt = s.off === 0 ? t.today : s.off === 1 ? t.tmr : t.days[s.date.getDay()];
      el("lsSlot").textContent = dayTxt + " · " + fmt(s.date, t);
      el("lsBook").dataset.slot = s.date.getTime();
    } else {
      el("lsSlot").textContent = "—";
    }
  }

  // عند الضغط على "احجز الآن" نعبّئ التاريخ والفترة تلقائيًا
  document.addEventListener("click", (e) => {
    const b = e.target.closest("#lsBook");
    if (!b || !b.dataset.slot) return;
    const d = new Date(+b.dataset.slot),
      fd = document.getElementById("fdate");
    if (fd) fd.value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const r = document.querySelector('input[name="ftime"][value="' + (d.getHours() < 12 ? "morning" : "evening") + '"]');
    if (r) r.checked = true;
  });

  refreshLiveStrip = renderLive;
  const _prev = applyLang;
  applyLang = function (l) {
    _prev(l);
    renderLive();
  };
  renderLive();
  setInterval(renderLive, 60000);
})();

/* =====================================================
   v5 — هيدر عند التمرير / حلقة زر الأعلى / تحقق النموذج
   ===================================================== */
(function () {
  /* الهيدر + حلقة التقدم على زر الرجوع للأعلى */
  const hd = document.querySelector("header"),
    top = document.getElementById("topBtn");
  let tick = false;
  function onScroll() {
    tick = false;
    const h = document.documentElement,
      max = h.scrollHeight - h.clientHeight;
    if (hd) hd.classList.toggle("scrolled", h.scrollTop > 24);
    if (top) top.style.setProperty("--sp", max > 0 ? Math.round((h.scrollTop / max) * 100) : 0);
  }
  window.addEventListener("scroll", () => { if (!tick) { tick = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* النموذج */
  const form = document.getElementById("apptForm");
  if (!form) return;
  form.noValidate = true;

  const MSG = {
    ar: {
      name: "اكتب اسمك الكامل (3 أحرف على الأقل).",
      phone: "رقم الهاتف غير صحيح. مثال: 0599123456",
      dept: "اختر القسم الطبي.",
      date: "اختر تاريخًا من اليوم فصاعدًا.",
      fri: "العيادة مغلقة يوم الجمعة، اختر يومًا آخر.",
      msg: "الملاحظات طويلة (الحد الأقصى 300 حرف).",
    },
    en: {
      name: "Enter your full name (at least 3 characters).",
      phone: "Invalid phone number. Example: 0599123456",
      dept: "Please choose a department.",
      date: "Choose a date from today onwards.",
      fri: "The clinic is closed on Fridays, pick another day.",
      msg: "Notes are too long (max 300 characters).",
    },
  };
  const ICONS = { fname: "👤", fphone: "📞", fdept: "🩺", fdoctor: "👨‍⚕️", fdate: "📅", fmsg: "📝" };
  const $f = (id) => document.getElementById(id);
  const m = (k) => (MSG[typeof lang !== "undefined" && MSG[lang] ? lang : "ar"])[k];

  const today = new Date(),
    iso = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
  if ($f("fdate")) $f("fdate").min = iso;
  if ($f("fmsg")) $f("fmsg").maxLength = 400;
  if ($f("fname")) $f("fname").autocomplete = "name";
  if ($f("fphone")) { $f("fphone").autocomplete = "tel"; $f("fphone").inputMode = "tel"; }

  /* لفّ الحقول بأيقونة + مكان رسالة الخطأ */
  Object.keys(ICONS).forEach((id) => {
    const inp = $f(id);
    if (!inp || inp.closest(".fld")) return;
    const w = document.createElement("div");
    w.className = "fld" + (inp.tagName === "TEXTAREA" ? " is-area" : "");
    inp.parentNode.insertBefore(w, inp);
    const ic = document.createElement("span");
    ic.className = "fld-ico";
    ic.setAttribute("aria-hidden", "true");
    ic.textContent = ICONS[id];
    const er = document.createElement("small");
    er.className = "fld-err";
    er.id = "err-" + id;
    er.setAttribute("role", "alert");
    w.append(ic, inp, er);
    inp.setAttribute("aria-describedby", er.id);
  });

  const phoneOk = (v) => {
    let d = v.replace(/[\s\-().]/g, "").replace(/^\+/, "");
    d = d.replace(/^(970|972)/, "0");
    return /^05\d{8}$/.test(d) || /^0[2-9]\d{7}$/.test(d);
  };
  const RULES = {
    fname: (v) => (v.trim().length >= 3 && /[\p{L}]{2,}/u.test(v) ? "" : m("name")),
    fphone: (v) => (phoneOk(v) ? "" : m("phone")),
    fdept: (v) => (v ? "" : m("dept")),
    fdate: (v) => {
      if (!v) return "";
      if (v < iso) return m("date");
      const d = new Date(v + "T12:00:00");
      return d.getDay() === 5 ? m("fri") : "";
    },
    fmsg: (v) => (v.length > 300 ? m("msg") : ""),
  };

  function check(id, quiet) {
    const inp = $f(id), w = inp && inp.closest(".fld");
    if (!inp || !w || !RULES[id]) return true;
    const err = RULES[id](inp.value);
    w.classList.toggle("invalid", !!err && !quiet);
    w.classList.toggle("valid", !err && inp.value.trim() !== "");
    inp.setAttribute("aria-invalid", err && !quiet ? "true" : "false");
    $f("err-" + id).textContent = err;
    return !err;
  }
  Object.keys(RULES).forEach((id) => {
    const inp = $f(id);
    if (!inp) return;
    inp.addEventListener("blur", () => { if (inp.value !== "" || inp.closest(".fld").classList.contains("invalid")) check(id); });
    inp.addEventListener("input", () => { if (inp.closest(".fld").classList.contains("invalid")) check(id); });
    inp.addEventListener("change", () => check(id));
  });

  const btn = form.querySelector(".submit-btn");
  form.addEventListener(
    "submit",
    (e) => {
      if (form.dataset.go === "1") { form.dataset.go = ""; return; } // مرّ التحقق، دع المعالج الأصلي يعرض التأكيد
      e.preventDefault();
      e.stopImmediatePropagation();
      const ids = Object.keys(RULES),
        bad = ids.filter((id) => !check(id));
      if (bad.length) {
        const first = $f(bad[0]);
        first.focus({ preventScroll: true });
        first.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      if (btn.classList.contains("loading")) return;
      btn.classList.add("loading");
      btn.setAttribute("aria-busy", "true");
      setTimeout(() => {
        btn.classList.remove("loading");
        btn.removeAttribute("aria-busy");
        form.dataset.go = "1";
        form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }, 1200);
    },
    true,
  );

  /* تحديث رسائل الخطأ عند تبديل اللغة */
  const _prevLang = applyLang;
  applyLang = function (l) {
    _prevLang(l);
    Object.keys(RULES).forEach((id) => { const w = $f(id) && $f(id).closest(".fld"); if (w && w.classList.contains("invalid")) check(id); });
  };
})();


/* تبويبات "أدوات ونصائح": الحاسبات / المدونة */
(function () {
  const tabs = document.querySelectorAll("[data-res]");
  tabs.forEach((b) =>
    b.addEventListener("click", () => {
      tabs.forEach((x) => x.classList.toggle("active", x === b));
      ["calc", "blog"].forEach((id) => (document.getElementById(id).hidden = id !== b.dataset.res));
    }),
  );
})();

/* ============================================================
   Live vitals in hero glass panel — subtle realistic variation
   ============================================================ */
(function () {
  const card = document.querySelector(".vitals-glass");
  if (!card) return;

  const vals = card.querySelectorAll(".vital b");
  if (vals.length < 3) return;

  // Base realistic values
  let hr = 72;       // heart rate
  let spo2 = 98;     // oxygen
  let temp = 36.6;   // temperature

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function tick() {
    // Small random walk
    hr = clamp(hr + (Math.random() - 0.48) * 2.4, 64, 88);
    spo2 = clamp(spo2 + (Math.random() - 0.5) * 0.6, 96, 99);
    temp = clamp(temp + (Math.random() - 0.5) * 0.08, 36.3, 37.0);

    const hrR = Math.round(hr);
    const spR = Math.round(spo2);
    const tR = temp.toFixed(1);

    // Flash color briefly when value changes noticeably
    const prevHr = parseInt(vals[0].textContent, 10);
    vals[0].textContent = hrR;
    vals[1].textContent = spR + "٪";
    vals[2].textContent = tR + "°";

    if (Math.abs(hrR - prevHr) >= 2) {
      vals[0].classList.add("pulse-up");
      setTimeout(() => vals[0].classList.remove("pulse-up"), 600);
    }
  }

  // Initial values already in HTML; start gentle updates
  setInterval(tick, 2200);
})();
