"use strict";
/* ==========================================================
   flow.js  –  منطق دورة المريض المشترك (يُحمَّل بعد app.js)
   زيارة ← وصفة ← صرف ← فحص ← نتائج ← فاتورة تلقائية
   ========================================================== */

const VISIT_ST = { run: "جارٍ", done: "مكتمل" };
const RX_ST = {
  new: "جديدة",
  done: "مصروفة",
  part: "مصروفة جزئياً",
  cancel: "ملغاة",
};
const LAB_ST = {
  new: "جديد",
  run: "قيد التنفيذ",
  done: "مكتمل",
  cancel: "ملغي",
};
const RX_BADGE = {
  جديدة: "blue",
  مصروفة: "green",
  "مصروفة جزئياً": "orange",
  ملغاة: "red",
};
const LAB_BADGE = {
  جديد: "blue",
  "قيد التنفيذ": "orange",
  مكتمل: "green",
  ملغي: "red",
};
const FREQS = [
  ["مرة يومياً", 1],
  ["مرتين يومياً", 2],
  ["3 مرات يومياً", 3],
  ["4 مرات يومياً", 4],
  ["عند اللزوم", 1],
];

const nowIso = () => new Date().toISOString();
// مدة الكشف بالثواني: durSec = ما تراكم من فترات سابقة، segStart = بداية الفترة الحالية (تتجدد عند إعادة فتح الكشف)
function visitSecs(v) {
  const acc = Number(v.durSec) || 0;
  if (v.status !== VISIT_ST.done) return acc + Math.max(0, (Date.now() - Date.parse(v.segStart || v.started)) / 1000);
  return acc || Math.max(0, (Date.parse(v.ended) - Date.parse(v.started)) / 1000) || 0;
}
const fmtClock = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return (h ? h + ":" + String(m).padStart(2, "0") : String(m).padStart(2, "0")) + ":" + String(s % 60).padStart(2, "0"); };
const timeText = (iso) =>
  new Date(iso).toLocaleTimeString("ar-EG-u-nu-latn", {
    hour: "2-digit",
    minute: "2-digit",
  });
const dateText = (iso) =>
  new Date(iso).toLocaleDateString("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function ageText(birth) {
  if (!birth) return "";
  const b = new Date(birth),
    n = new Date();
  if (isNaN(b)) return "";
  let y = n.getFullYear() - b.getFullYear();
  if (
    n.getMonth() < b.getMonth() ||
    (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())
  )
    y--;
  if (y >= 2) return y + " سنة";
  const m = Math.max(
    0,
    (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth(),
  );
  return m + " شهر";
}

/* ---------- ملف المريض حسب صلاحيات الدور (خصوصية الحقول) ---------- */
const PT_LABELS = [
  ["name", "الاسم"],
  ["birth", "تاريخ الميلاد"],
  ["gender", "الجنس"],
  ["nat", "الجنسية"],
  ["mobile", "الجوال"],
  ["tel", "الهاتف"],
  ["address", "العنوان"],
  ["friend", "أقرب شخص"],
  ["friendTel", "هاتف أقرب شخص"],
  ["chronic", "الأمراض المزمنة"],
  ["note", "ملاحظة"],
  ["date", "تاريخ التسجيل"],
];

function allergyBanner(p) {
  return p && p.allergies && fieldAllowed("patient", "allergies")
    ? `<div class="alert-box danger">${icon("alert")}<div><strong>حساسية مسجّلة</strong><br>${esc(p.allergies)}</div></div>`
    : "";
}
// بطاقة مختصرة (اسم + عمر + جنس + تنبيه الحساسية) بحسب ما يراه الدور
function patientHead(id) {
  const p = DB.find("patients", id);
  if (!p) return '<div class="pt-card">مريض غير موجود</div>';
  const bits = [];
  if (fieldAllowed("patient", "birth") && p.birth) bits.push(ageText(p.birth));
  if (fieldAllowed("patient", "gender") && p.gender) bits.push(p.gender);
  const imgSrc = fieldAllowed("patient", "img") ? safeImgSrc(p.img) : "";
  const img = imgSrc
    ? `<img src="${escapeHtml(imgSrc)}" alt="">`
    : `<span class="pt-ph">${icon("user", 26)}</span>`;
  return `<div class="pt-card">${img}<div class="pt-main"><div class="pt-name">${fieldAllowed("patient", "name") ? esc(p.name) : "مريض #" + p.id}</div>
    <div class="pt-sub">رقم ${p.id}${bits.length ? " · " + bits.map(esc).join(" · ") : ""}</div></div></div>`;
}
const patientCard = (id) =>
  patientHead(id) + allergyBanner(DB.find("patients", id));
// ملف كامل: الحقول المسموحة فقط + عدد المحجوب + سجل الزيارات (للطبيب/المدير)
function patientFile(id) {
  const p = DB.find("patients", id);
  if (!p) return "";
  const rows = [],
    hidden = [];
  PT_LABELS.forEach(([k, l]) => {
    if (!fieldAllowed("patient", k)) return hidden.push(l);
    let v = p[k];
    if (k === "nat") v = nameOf("nationalities", p.nat);
    if (k === "birth" && p.birth) v = p.birth + " (" + ageText(p.birth) + ")";
    if (v) rows.push(`<div><span>${l}</span><b>${esc(v)}</b></div>`);
  });
  if (!fieldAllowed("visit", "diagnosis"))
    hidden.push("السجل الطبي (التشخيص والزيارات)");
  let hist = "";
  if (fieldAllowed("visit", "diagnosis") && me().role !== "pharmacist") {
    const own = ownDoctor();
    const vs = DB.get("visits")
      .filter(
        (v) =>
          String(v.patient) === String(id) &&
          (own == null || String(v.doctor) === own),
      )
      .reverse();
    hist =
      `<h4 class="sub-h">سجل الزيارات</h4>` +
      (vs.length
        ? `<div class="table-wrap"><table class="grid"><thead><tr><th>التاريخ</th><th>الطبيب</th><th>التشخيص</th><th>الحالة</th></tr></thead><tbody>${vs
            .map(
              (v) =>
                `<tr><td>${esc(v.date)}</td><td>${esc(nameOf("doctors", v.doctor))}</td><td>${esc(v.diagnosis || "—")}</td><td><span class="badge ${v.status === VISIT_ST.done ? "green" : "orange"}">${esc(v.status)}</span></td></tr>`,
            )
            .join("")}</tbody></table></div>`
        : '<div class="np-empty">لا توجد زيارات مسجلة</div>');
  }
  return `${patientHead(id)}${allergyBanner(p)}
    <div class="kv-grid">${rows.join("")}</div>
    ${hidden.length ? `<div class="priv-note">${icon("shield")} ${hidden.length} حقول محجوبة عن دورك (${esc(ROLES[me().role].label)}): ${esc(hidden.join("، "))}</div>` : ""}${hist}`;
}

/* ---------- حساسية الدواء ---------- */
function allergyHits(patient, med) {
  const al = norm((patient && patient.allergies) || "");
  if (!al || !med) return [];
  const keys = String(med.keys || "")
    .split(/[,،]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .concat(String(med.name).split(" ")[0]);
  return [
    ...new Set(keys.filter((k) => norm(k).length > 2 && al.includes(norm(k)))),
  ];
}

/* ---------- نتيجة الفحص: طبيعي / مرتفع / منخفض ---------- */
function labFlag(t, val) {
  if (t.kind === "text") return "";
  const n = parseFloat(String(val).replace(",", "."));
  if (isNaN(n)) return "";
  const has = (x) => x !== "" && x != null && !isNaN(Number(x));
  if (has(t.low) && n < Number(t.low)) return "L";
  if (has(t.high) && n > Number(t.high)) return "H";
  return "N";
}
const FLAG_TXT = { H: "مرتفع", L: "منخفض", N: "طبيعي" };
const flagHtml = (f) =>
  f ? `<span class="flag f-${f}">${FLAG_TXT[f]}</span>` : "";
const rangeText = (t) =>
  t.kind === "text"
    ? "—"
    : t.low !== "" && t.high !== "" && t.low != null
      ? t.low + " – " + t.high
      : "—";

/* ---------- المخزون ---------- */
function logStock(med, delta, reason) {
  DB.insert("stocklog", {
    date: nowIso(),
    med: med.id,
    name: med.name,
    delta,
    reason,
    user: me().fullName,
  });
}
const medStatus = (m) => {
  const d = Math.floor((new Date(m.expiry) - new Date(today())) / 86400000);
  return {
    expired: m.expiry && d < 0,
    soon: m.expiry && d >= 0 && d <= 60,
    days: d,
    low: Number(m.qty) <= Number(m.min),
    out: Number(m.qty) <= 0,
  };
};

/* ---------- دفعات الدواء (batches) + الصرف الأقدم أولاً (FIFO) + البدائل ----------
   جدول medbatches: { id, med, lot, expiry, qty, received, note }
   medicines.qty = مجموع الدفعات الصالحة فقط (غير المنتهية) | medicines.expiry = أقرب دفعة صالحة
   medicines.expiredQty = كمية دفعات منتهية بانتظار الشطب (لا تُصرف ولا تُحتسب متوفرة) */
const GENERIC_SEED = { "أوغمنتين": "أموكسيسيلين + حمض الكلافولانيك" };
const batchInfo = (b) => {
  const d = b.expiry ? Math.floor((new Date(b.expiry) - new Date(today())) / 86400000) : 99999;
  return { days: d, expired: !!b.expiry && d < 0, soon: !!b.expiry && d >= 0 && d <= 60 };
};
const fifoOrder = (a, b) =>
  String(a.expiry || "9999-12-31").localeCompare(String(b.expiry || "9999-12-31")) || Number(a.id) - Number(b.id);
const medBatches = (medId) =>
  DB.get("medbatches").filter((b) => String(b.med) === String(medId)).sort(fifoOrder);
function calcMedStock(m, batches) {
  const mine = batches.filter((b) => String(b.med) === String(m.id) && Number(b.qty) > 0);
  const ok = mine.filter((b) => !batchInfo(b).expired).sort(fifoOrder);
  const bad = mine.filter((b) => batchInfo(b).expired).sort(fifoOrder);
  return {
    qty: ok.reduce((s, b) => s + Number(b.qty), 0),
    expiry: ok.length ? ok[0].expiry || "" : bad.length ? bad[0].expiry : "",
    expiredQty: bad.reduce((s, b) => s + Number(b.qty), 0),
  };
}
// ترحيل أول مرة (دفعة افتتاحية من الكمية الحالية) + إعادة احتساب المجاميع (تنتهي الدفعات مع مرور الأيام)
function refreshMedStock() {
  const meds = DB.get("medicines");
  if (!meds.length) return;
  const batches = DB.get("medbatches");
  let bCh = false, mCh = false;
  meds.forEach((m) => {
    if (!m.batched) {
      if (Number(m.qty) > 0 && !batches.some((b) => String(b.med) === String(m.id))) {
        batches.push({ id: batches.length ? Math.max(...batches.map((b) => Number(b.id))) + 1 : 1, med: m.id, lot: "افتتاحي", expiry: m.expiry || "", qty: Number(m.qty), received: nowIso(), note: "ترحيل المخزون السابق" });
        bCh = true;
      }
      m.batched = true; mCh = true;
    }
    if (m.generic === undefined) { m.generic = GENERIC_SEED[m.name] || m.name; mCh = true; }
    if (m.barcode === undefined) { m.barcode = ""; mCh = true; }
    const st = calcMedStock(m, batches);
    if (Number(m.qty) !== st.qty || (m.expiry || "") !== st.expiry || Number(m.expiredQty || 0) !== st.expiredQty) {
      m.qty = st.qty; m.expiry = st.expiry; m.expiredQty = st.expiredQty; mCh = true;
    }
  });
  if (bCh) DB.set("medbatches", batches);
  if (mCh) DB.set("medicines", meds);
}
function receiveBatch(medId, o) {
  const b = DB.insert("medbatches", { med: medId, lot: o.lot, expiry: o.expiry, qty: Number(o.qty), received: nowIso(), note: o.note || "" });
  refreshMedStock();
  return b;
}
// صرف n وحدة بالأقدم انتهاءً أولاً. تعيد الدفعات المستعملة والنقص (short>0 = لم تكفِ الدفعات الصالحة)
function takeFifo(medId, n) {
  const all = DB.get("medbatches");
  let left = Number(n);
  const used = [];
  all.filter((b) => String(b.med) === String(medId) && Number(b.qty) > 0 && !batchInfo(b).expired).sort(fifoOrder).forEach((b) => {
    if (left <= 0) return;
    const t = Math.min(left, Number(b.qty));
    b.qty = Number(b.qty) - t; left -= t;
    used.push({ batch: b.id, lot: b.lot, expiry: b.expiry || "", qty: t });
  });
  DB.set("medbatches", all);
  refreshMedStock();
  return { used, short: left };
}
// معاينة الصرف (بدون تعديل): أي الدفعات ستُستعمل
function fifoPreview(medId, n) {
  let left = Number(n) || 0;
  const used = [];
  medBatches(medId).filter((b) => Number(b.qty) > 0 && !batchInfo(b).expired).forEach((b) => {
    if (left <= 0) return;
    const t = Math.min(left, Number(b.qty));
    left -= t; used.push({ lot: b.lot, expiry: b.expiry || "", qty: t });
  });
  return used;
}
const lotsText = (used) => (used || []).map((u) => `${u.lot || "—"}${u.expiry ? " (" + u.expiry + ")" : ""} × ${u.qty}`).join("، ");
// بدائل: نفس المادة الفعّالة ونفس التركيز، متوفرة وصالحة وبلا تعارض مع حساسية المريض
const medKey = (s) => norm(String(s || "")).replace(/\s+/g, "");
function medSubstitutes(m, patient) {
  const g = medKey(m && m.generic), st = medKey(m && m.strength);
  if (!g || !st) return [];
  return DB.get("medicines")
    .filter((x) => String(x.id) !== String(m.id) && x.active !== false && medKey(x.generic) === g && medKey(x.strength) === st &&
      Number(x.qty) > 0 && !medStatus(x).expired && !allergyHits(patient, x).length)
    .sort((a, b) => (a.form === m.form ? 0 : 1) - (b.form === m.form ? 0 : 1) || String(a.expiry).localeCompare(String(b.expiry)));
}
try { refreshMedStock(); } catch (e) { console.error(e); }

/* ---------- باركود Code 39 (SVG) لطباعة رقم الوصفة وقراءته بماسح عادي ---------- */
const C39 = { "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn", K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn",
  N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn", U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn", Z: "nwwnwnnnn",
  "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "*": "nwnnwnwnn" };
function code39Svg(text, h) {
  const t = "*" + String(text).toUpperCase().replace(/[^0-9A-Z\-. ]/g, "") + "*";
  let x = 0, bars = "";
  [...t].forEach((ch, ci) => {
    C39[ch].split("").forEach((w, i) => {
      const wd = w === "w" ? 3 : 1;
      if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${wd}" height="${h || 36}" />`;
      x += wd;
    });
    if (ci < t.length - 1) x += 1;           // فاصل بين الأحرف
  });
  return `<svg class="bc39" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} ${h || 36}" preserveAspectRatio="none" role="img" aria-label="${esc(text)}" fill="#000">${bars}</svg>`;
}

/* ---------- الدفع قبل الوصفة ----------
   لا تُصرف الوصفة ولا تُطبع للمريض قبل أن تُسدَّد فاتورة زيارته في الاستقبال.
   الشرط: للزيارة فاتورة غير ملغية، الوصفة مضافة إليها، ولا متبقٍّ عليها.
   تعيد: { ok, text, inv, rem }  (text = سبب المنع بالعربية) */
const invRemaining = (inv) =>
  Math.max(
    0,
    Number(inv.sum || 0) -
      Number(inv.discount || 0) -
      Number(inv.returned || 0) - // قيمة المرتجعات (js/finance.js)
      Number(inv.paid || 0),
  );
const visitInvoice = (visitId) =>
  DB.get("invoices").find((i) => String(i.visit) === String(visitId));
function rxPayment(rx) {
  const inv = rx && visitInvoice(rx.visit);
  if (!inv) return { ok: false, text: "لا توجد فاتورة لهذه الزيارة بعد" };
  if (inv.situation === "ملغية")
    return { ok: false, inv, text: "فاتورة الزيارة #" + inv.id + " ملغية" };
  const covered = (inv.items || []).some(
    (l) => l.src === "rx" && String(l.rx) === String(rx.id),
  );
  if (!covered)
    return {
      ok: false,
      inv,
      text:
        "الوصفة غير مضافة إلى الفاتورة #" +
        inv.id +
        " — على الاستقبال إعادة فتح الفاتورة وتسويتها",
    };
  const rem = invRemaining(inv);
  if (rem > 0)
    return {
      ok: false,
      inv,
      rem,
      text:
        "بانتظار السداد في الاستقبال — المتبقي " +
        money(rem) +
        " (فاتورة #" +
        inv.id +
        ")",
    };
  return { ok: true, inv, rem: 0 };
}
const isRxOpen = (r) => r.status === RX_ST.new || r.status === RX_ST.part;
// بعد أي تسوية: أخبر الصيدلية بالوصفات التي أصبحت مسدّدة وجاهزة للصرف
function notifyPaidRx(visitId) {
  DB.get("rx")
    .filter((r) => String(r.visit) === String(visitId) && isRxOpen(r))
    .filter((r) => rxPayment(r).ok && !r.payNotified)
    .forEach((r) => {
      DB.update("rx", r.id, { payNotified: true });
      notify({
        to: "pharmacist",
        type: "rx",
        text: `تم سداد الفاتورة — الوصفة #${r.id} للمريض ${nameOf("patients", r.patient)} جاهزة للصرف`,
        link: "rx.html",
      });
    });
}

/* ---------- الفاتورة التلقائية: كشف + فحوصات + أدوية الوصفات ---------- */
function syncInvoice(visitId) {
  const v = DB.find("visits", visitId);
  if (!v) return null;
  const auto = [];
  const consult =
    DB.get("services").find((s) => s.name === "كشف") || DB.get("services")[0];
  if (consult)
    auto.push({
      name: consult.name,
      price: Number(consult.price),
      qty: 1,
      sum: Number(consult.price),
      src: "visit",
    });
  DB.get("labreqs")
    .filter(
      (r) => String(r.visit) === String(visitId) && r.status !== LAB_ST.cancel,
    )
    .forEach((r) =>
      r.items.forEach((it) =>
        auto.push({
          name: "فحص: " + it.name,
          price: Number(it.price),
          qty: 1,
          sum: Number(it.price),
          src: "lab",
        }),
      ),
    );
  DB.get("rx")
    .filter(
      (r) => String(r.visit) === String(visitId) && r.status !== RX_ST.cancel,
    )
    .forEach((r) =>
      r.items.forEach((it) => {
        // تُحاسَب الكمية الموصوفة (الدفع قبل الصرف) وليس المصروفة فقط
        if (Number(it.qty) > 0)
          auto.push({
            name: "دواء: " + it.name,
            price: Number(it.price),
            qty: Number(it.qty),
            sum: Number(it.price) * Number(it.qty),
            src: "rx",
            rx: r.id,
          });
      }),
    );

  let inv = DB.get("invoices").find((i) => String(i.visit) === String(visitId));
  if (!inv) {
    // فاتورة كشف أُنشئت عند تسجيل المريض (قبل الزيارة): تُربط بزيارته في نفس اليوم بدل إنشاء فاتورة ثانية،
    // فيبقى ما دفعه المريض محسوباً ولا يُحاسَب على الكشف مرتين.
    const pre = findPreInvoice(v.patient, v.doctor, v.date || today(), v.appt);
    if (pre) {
      DB.update("invoices", pre.id, { visit: v.id, doctor: v.doctor, clinic: pre.clinic || (DB.find("doctors", v.doctor) || {}).clinic || null, pre: false, auto: true });
      inv = DB.find("invoices", pre.id);
    }
  }
  if (inv && inv.situation !== "مفتوحة") return inv; // فاتورة مغلقة/ملغاة لا تُعدَّل تلقائياً
  const manual = inv ? (inv.items || []).filter((i) => !i.src) : []; // سطور أضافها الاستقبال يدوياً تبقى
  const items = auto.concat(manual);
  const sum = items.reduce((s, l) => s + l.sum, 0);
  if (inv) {
    const net = Math.max(
      0,
      sum -
        Number(inv.discount || 0) -
        Number(inv.returned || 0) -
        Number(inv.paid || 0),
    );
    DB.update("invoices", inv.id, { items, sum, net });
  } else {
    const doc = DB.find("doctors", v.doctor) || {};
    inv = DB.insert("invoices", {
      date: nowText(),
      dateKey: v.date || today(),
      user: me().id,
      type: "نقد",
      situation: "مفتوحة",
      patient: v.patient,
      doctor: v.doctor,
      clinic: doc.clinic || null,
      sum,
      discount: 0,
      paid: 0,
      net: sum,
      items,
      visit: v.id,
      auto: true,
    });
  }
  return DB.find("invoices", inv.id);
}

/* ---------- طلب تحصيل مبلغ إضافي (الدفع المسبق للكشفية ثم فاتورة إضافية) ----------
   يُستدعى بعد أن يطلب الطبيب فحوصات (أو أي بند إضافي). يُحدّث الفاتورة تلقائياً (syncInvoice)،
   يسجّل payAsk عليها، ويُشعر الاستقبال (يظهر له نافذة «تحصيل الآن» — js/core/notify.js).
   what: وصف الطلب، added: قيمة البنود المضافة. تعيد الفاتورة أو null إن لم يكن هناك ما يُحصَّل. */
function askPayment(visitId, what, added) {
  const inv = syncInvoice(visitId);
  if (!inv || inv.situation === "ملغية") return null;
  const pn = nameOf("patients", inv.patient);
  if (inv.situation !== "مفتوحة") {
    // فاتورة مغلقة: syncInvoice لا تعدّلها، فلا تُضاف الفحوصات لها — يُنبَّه الاستقبال ليعيد فتحها من التسوية
    notify({
      to: "reception",
      type: "pay",
      text: `${what} للمريض ${pn} — فاتورة الزيارة #${inv.id} مغلقة ولم تُضف الفحوصات إليها، أعد فتحها من التسوية`,
      link: "invoice.html",
    });
    return null;
  }
  const rem = invRemaining(inv);
  if (rem <= 0) return null;
  const amount = Math.min(rem, Number(added) > 0 ? Number(added) : rem);
  DB.update("invoices", inv.id, { payAsk: { at: nowIso(), amount, what, by: me() ? me().id : null } });
  notify({
    to: "reception",
    type: "pay",
    text: `${what} للمريض ${pn} — مطلوب تحصيل ${money(amount)}` + (rem > amount ? ` (المتبقي الكلي على الفاتورة ${money(rem)})` : ""),
    link: "cashier.html?pay=" + inv.id,
  });
  return DB.find("invoices", inv.id);
}

/* ---------- حالة سداد طلب مختبر ----------
   «مسدّد» = المدفوع يغطي الكشف + الفحوصات (الأدوية لا تدخل في الحساب هنا).
   لا نمنع إلا عندما نعرف يقيناً أنه غير مسدّد (لا فاتورة = لا منع).  تعيد { ok, text, inv, due } */
function labPayState(req) {
  const inv = req && visitInvoice(req.visit);
  if (!inv || inv.situation === "ملغية") return { ok: true };
  const lines = inv.items || [];
  const unbilled = (req.items || []).some((it) => !lines.some((l) => l.src === "lab" && l.name === "فحص: " + it.name));
  if (unbilled) return { ok: false, inv, text: "فحوصات الطلب #" + req.id + " لم تُضف إلى فاتورة الزيارة #" + inv.id };
  const due = Math.max(
    0,
    lines.filter((l) => l.src === "visit" || l.src === "lab").reduce((s, l) => s + Number(l.sum || 0), 0) -
      Number(inv.discount || 0) - Number(inv.returned || 0),
  );
  if (Number(inv.paid || 0) >= due) return { ok: true, inv, due };
  return { ok: false, inv, due, text: "الفحوصات غير مسدّدة (الفاتورة #" + inv.id + " — المطلوب " + money(due) + "، المدفوع " + money(inv.paid || 0) + ")" };
}

/* ---------- بيانات تجريبية للمدير (مرضى + مواعيد اليوم) ---------- */
function seedDemoData() {
  if (DB.get("patients").length) return 0;
  const mk = (id, name, birth, gender, mobile, allergies, chronic) => ({
    id,
    name,
    birth,
    gender,
    nat: 1,
    tel: "092" + mobile.slice(3),
    mobile,
    address: "نابلس",
    friend: "قريب " + name.split(" ")[0],
    friendTel: "0599000" + id,
    date: nowText(),
    note: "تجريبي",
    allergies: allergies || "",
    chronic: chronic || "",
    img: "",
  });
  const pts = [
    mk(1, "ليلى حسن عودة", "1988-04-12", "أنثى", "0599111222", "بنسلين"),
    mk(2, "محمد سامي نصار", "1975-09-03", "ذكر", "0599333444", "", "سكري النوع الثاني"),
    mk(3, "يزن أحمد قاسم", "2019-06-20", "ذكر", "0599555666", "إيبوبروفين"),
    mk(4, "هالة يوسف ريان", "1962-01-25", "أنثى", "0599777888", "", "ارتفاع ضغط الدم، هشاشة عظام"),
  ];
  pts.forEach((p) => DB.insert("patients", p));
  const t = today();
  [
    [1, 1, "09:00"],
    [2, 1, "09:30"],
    [3, 3, "10:00"],
    [4, 1, "10:30"],
    [2, 2, "11:00"],
  ].forEach(([p, d, tm], i) =>
    DB.insert("appointments", {
      id: i + 1,
      patient: p,
      doctor: d,
      date: t,
      time: tm,
      status: "محجوز",
    }),
  );
  // حجزان من الموقع: ملفان ناقصان (يكتملان من الاستقبال قبل تسجيل الحضور)
  createOnlineBooking({ name: "سامر خالد", mobile: "0599123456", birth: "1990-02-14", gender: "ذكر", doctor: 1, date: t, time: "11:30" });
  createOnlineBooking({ name: "رنا ناصر", mobile: "0599654321", doctor: 2, date: t, time: "12:00" });
  seedDemoHistory();
  seedDemoReports();
  return pts.length;
}

/* ---------- بيانات تجريبية للتقارير: ~6 أشهر من الزيارات والفواتير والوصفات والمشتريات ---------- */
function seedDemoReports() {
  if (DB.get("visits").filter((v) => v.demoRep).length) return;
  let seedN = 7;
  const rnd = () => ((seedN = (seedN * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const pts = DB.get("patients"), meds = DB.get("medicines"), tests = DB.get("labtests");
  if (!pts.length) return;
  const medPool = [1, 1, 1, 4, 4, 7, 7, 6, 8, 5, 2, 3, 9, 12];
  const dxs = [["نزلة برد", "احتقان وسعال"], ["التهاب حلق", "ألم عند البلع"], ["ارتفاع ضغط", "صداع ودوخة"], ["التهاب معدة", "ألم في المعدة"], ["حساسية موسمية", "عطاس وحكة"], ["متابعة دورية", "فحص دوري"]];
  const svc = DB.find("services", 1), visitFee = svc ? Number(svc.price) : 50;
  const now = new Date();
  for (let mo = 5; mo >= 0; mo--) {
    const n = 7 + Math.floor(rnd() * 7) + (mo < 2 ? 3 : 0);
    for (let k = 0; k < n; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() - mo, 1 + Math.floor(rnd() * 27), 9 + Math.floor(rnd() * 7), 15);
      if (d > now) continue;
      const day = ymd(d), iso = d.toISOString(), pid = pick(pts).id, did = rnd() < 0.62 ? 1 : 2, pat = DB.find("patients", pid);
      const [dx, cmp] = pick(dxs);
      const v = DB.insert("visits", { appt: null, patient: pid, doctor: did, date: day, status: VISIT_ST.done, started: iso, ended: iso, durSec: 300 + (Math.floor(d.getTime() / 1000) % 900), vitals: {}, complaint: cmp, history: "", diagnosis: dx, notes: "", followUp: "", demo: true, demoRep: true });
      const lines = [{ name: "كشف", price: visitFee, qty: 1, sum: visitFee, src: "visit" }];
      const items = [];
      for (let j = 0, c = 1 + Math.floor(rnd() * 2); j < c; j++) {
        const m = DB.find("medicines", pick(medPool));
        if (!m || allergyHits(pat, m).length || items.some((x) => x.med === m.id)) continue;
        const qty = 1 + Math.floor(rnd() * 3) * 3;
        items.push({ med: m.id, name: m.name, strength: m.strength, form: m.form, price: Number(m.price), units: 1, freq: "مرتين يومياً", days: 5, qty, note: "", dispensed: qty });
      }
      let rxId = null;
      if (items.length) {
        const r = DB.insert("rx", { visit: v.id, patient: pid, doctor: did, date: day, created: iso, status: RX_ST.done, items, dispensedBy: "الصيدلاني", dispensedAt: iso, payNotified: true, demo: true });
        rxId = r.id;
        items.forEach((it) => lines.push({ name: "دواء: " + it.name, price: it.price, qty: it.qty, sum: it.price * it.qty, src: "rx", rx: r.id }));
      }
      if (tests.length && rnd() < 0.3) {
        const t = pick(tests), val = t.kind === "text" ? "طبيعي" : String(Math.round((Number(t.low || 0) + (Number(t.high || 10) - Number(t.low || 0)) * (0.6 + rnd() * 0.7)) * 10) / 10);
        DB.insert("labreqs", { visit: v.id, patient: pid, doctor: did, date: day, created: iso, status: LAB_ST.done, priority: "عادي", clinical: dx, items: [{ test: t.id, name: t.name, unit: t.unit, low: t.low, high: t.high, kind: t.kind, price: Number(t.price), result: val, flag: labFlag(t, val) }], seen: true, doneAt: iso, doneBy: "فني المختبر", demo: true });
        lines.push({ name: "فحص: " + t.name, price: Number(t.price), qty: 1, sum: Number(t.price), src: "lab" });
      }
      const sum = lines.reduce((s, l) => s + l.sum, 0), discount = rnd() < 0.12 ? 5 : 0;
      const partial = mo === 0 && rnd() < 0.25, paid = partial ? Math.floor((sum - discount) / 2) : sum - discount;
      const doc = DB.find("doctors", did) || {};
      DB.insert("invoices", { date: day, dateKey: day, user: 1, type: pick(["نقد", "نقد", "شبكة"]), situation: partial ? "مفتوحة" : "مغلقة", patient: pid, doctor: did, clinic: doc.clinic || null, sum, discount, paid, net: sum - discount - paid, items: lines, visit: v.id, auto: true, demo: true });
    }
    // مشتريات الشهر من المورّد
    if (DB.get("suppliers").length && DB.get("supplies").length) {
      for (let b = 0, c = 1 + Math.floor(rnd() * 2); b < c; b++) {
        const d = new Date(now.getFullYear(), now.getMonth() - mo, 2 + Math.floor(rnd() * 25));
        if (d > now) continue;
        const ls = DB.get("supplies").slice(0, 3 + Math.floor(rnd() * 2)).map((s) => { const q = 2 + Math.floor(rnd() * 6), c2 = Number(s.cost) || 10; return { item: s.id, name: s.name, qty: q, cost: c2, sum: q * c2 }; });
        const total = ls.reduce((s, l) => s + l.sum, 0);
        DB.insert("purchases", { date: ymd(d), supplier: DB.get("suppliers")[0].id, invoiceNo: "", status: "received", lines: ls, total, paid: mo === 0 && rnd() < 0.4 ? Math.floor(total / 2) : total, note: "تجريبي", user: "النظام", payments: [], demo: true });
      }
    }
  }
}

/* ---------- سجل طبي تجريبي (زيارات + وصفات + فحوصات سابقة) ليظهر الخط الزمني ممتلئاً ---------- */
function seedDemoHistory() {
  const ago = (n, hh) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    const day = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    d.setHours(hh, 15, 0, 0);
    return { day, iso: d.toISOString() };
  };
  const plus = (n) => ago(-n, 9).day;
  const rxItems = (list) =>
    list
      .map(([mid, units, freq, days, qty, note]) => {
        const m = DB.find("medicines", mid);
        return m && { med: m.id, name: m.name, strength: m.strength, form: m.form, price: Number(m.price), units, freq, days, qty, note: note || "", dispensed: qty };
      })
      .filter(Boolean);
  const labItems = (list) =>
    list
      .map(([tid, val]) => {
        const t = DB.find("labtests", tid);
        return t && { test: t.id, name: t.name, unit: t.unit, low: t.low, high: t.high, kind: t.kind, price: Number(t.price), result: String(val), flag: labFlag(t, val) };
      })
      .filter(Boolean);
  // [مريض، قبل كم يوم، ساعة، شكوى، تشخيص، علامات، ملاحظات، متابعة، أدوية، فحوصات]
  [
    [1, 62, 10, "سعال وحرارة منذ 3 أيام", "التهاب الشعب الهوائية", { bp: "118/76", pulse: "88", temp: "38.2", weight: "64", height: "165", spo2: "97" }, "حساسية بنسلين — تجنّب الأموكسيسيلين", "",
      [[5, 1, "مرة يومياً", 3, 3, "قبل الأكل بساعة"], [1, 1, "3 مرات يومياً", 3, 9, "عند الحرارة"]], [[6, 12.8], [5, 13.2]]],
    [1, 14, 11, "صداع متكرر منذ أسبوع", "صداع توتري", { bp: "122/80", pulse: "76", temp: "36.7", weight: "63", height: "165", spo2: "98" }, "نصيحة: نوم كافٍ وتقليل الكافيين", plus(7),
      [[1, 1, "عند اللزوم", 5, 10, "عند الصداع"]], []],
    [2, 30, 9, "عطش وتعب وكثرة التبوّل", "سكري النوع الثاني — اكتشاف حديث", { bp: "135/88", pulse: "82", temp: "36.8", weight: "92", height: "178", spo2: "97" }, "حمية وتمارين، متابعة بعد شهر", "",
      [[6, 1, "مرتين يومياً", 30, 60, "بعد الأكل"]], [[1, 168], [2, 7.9], [3, 215], [4, 180]]],
    [2, 5, 10, "متابعة السكري", "سكري النوع الثاني — تحت المتابعة", { bp: "128/84", pulse: "78", temp: "36.6", weight: "90", height: "178", spo2: "98" }, "تحسّن طفيف، الاستمرار على العلاج", plus(3),
      [[6, 1, "مرتين يومياً", 30, 60, "بعد الأكل"]], [[1, 142]]],
  ].forEach(([pid, d, hh, complaint, diagnosis, vitals, notes, followUp, rx, lab]) => {
    const t = ago(d, hh);
    const v = DB.insert("visits", { appt: null, patient: pid, doctor: 1, date: t.day, status: VISIT_ST.done, started: t.iso, ended: t.iso, durSec: 420 + ((d * 37) % 540), vitals, complaint, history: "", diagnosis, notes, followUp, demo: true });
    if (rx.length)
      DB.insert("rx", { visit: v.id, patient: pid, doctor: 1, date: t.day, created: t.iso, status: RX_ST.done, items: rxItems(rx), dispensedBy: "الصيدلاني", dispensedAt: t.iso, payNotified: true, demo: true });
    if (lab.length)
      DB.insert("labreqs", { visit: v.id, patient: pid, doctor: 1, date: t.day, created: t.iso, status: LAB_ST.done, priority: "عادي", clinical: diagnosis, items: labItems(lab), seen: true, doneAt: t.iso, doneBy: "فني المختبر", demo: true });
  });
}

/* ---------- «التالي في الطابور» (للطبيب ولوحة الرئيسية) ----------
   الأولوية: كشف جارٍ ← مريض حضر وينتظر ← أقرب موعد محجوز لم يحضر بعد */
function queueState(doctorId, date) {
  date = date || today();
  const visits = DB.get("visits");
  const appts = DB.get("appointments")
    .filter(
      (a) =>
        a.date === date &&
        !apptInactive(a.status) &&
        (doctorId == null ||
          doctorId === "" ||
          String(a.doctor) === String(doctorId)),
    )
    .sort((a, b) => a.time.localeCompare(b.time));
  const vOf = (a) => visits.find((v) => String(v.appt) === String(a.id));
  const running = appts.filter((a) => {
    const v = vOf(a);
    return v && v.status === VISIT_ST.run;
  });
  const waiting = appts.filter((a) => !vOf(a) && a.status === "تم الحضور");
  const booked = appts.filter((a) => !vOf(a) && a.status !== "تم الحضور");
  const nowT = new Date().toTimeString().slice(0, 5);
  const upcoming = booked.filter((a) => a.time >= nowT)[0] || booked[0];
  let next = null,
    kind = null;
  if (running.length) {
    next = running[0];
    kind = "run";
  } else if (waiting.length) {
    next = waiting[0];
    kind = "wait";
  } else if (upcoming) {
    next = upcoming;
    kind = "soon";
  }
  return {
    next,
    kind,
    visit: next ? vOf(next) : null,
    running,
    waiting,
    booked,
    after: appts.filter((a) => !vOf(a)).filter((a) => !next || a.id !== next.id)
      .length,
  };
}
// بطاقة HTML جاهزة؛ opts.start = تفعيل زر بدء الكشف
function nextQueueHtml(q, canStart) {
  if (!q.next)
    return `<div class="nextq empty"><span class="nq-ic">${icon("check")}</span><div class="nq-b"><div class="nq-k">التالي في الطابور</div><div class="nq-n">لا يوجد مرضى بانتظارك الآن</div></div></div>`;
  const a = q.next,
    p = DB.find("patients", a.patient) || {},
    v = q.visit;
  const label = {
    run: "كشف جارٍ الآن",
    wait: "حضر وينتظر",
    soon: "الموعد القادم",
  }[q.kind];
  const act = v
    ? `<a class="btn btn-primary" href="visit.html?id=${v.id}">${icon("play")} متابعة الكشف</a>`
    : canStart
      ? `<button class="btn btn-success" type="button" data-start="${a.id}">${icon("play")} بدء الكشف</button>`
      : "";
  const meta = [p.birth ? ageText(p.birth) : "", p.gender || ""]
    .filter(Boolean)
    .join(" · ");
  return `<div class="nextq ${q.kind}"><span class="nq-ic">${icon(q.kind === "run" ? "activity" : q.kind === "wait" ? "clock" : "calendar")}</span>
    <div class="nq-b"><div class="nq-k">التالي في الطابور · ${label}</div>
      <div class="nq-n">${esc(nameOf("patients", a.patient))}${p.allergies ? ` <span class="badge red" title="حساسية مسجّلة">${icon("alert", 12)} حساسية</span>` : ""}</div>
      <div class="nq-m">${esc(a.time)}${meta ? " · " + esc(meta) : ""}${q.after ? ` · ${q.after} بعده` : ""}</div></div>
    <div class="nq-a">${act}</div></div>`;
}
