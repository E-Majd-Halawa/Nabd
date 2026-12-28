buildLayout("dashboard.html", "الرئيسية");
const U = me(),
  own = ownDoctor() != null,
  todayS = today();
const canOpen = (f) => !PAGE_PERM[f] || can(PAGE_PERM[f]);
const BADGE = { محجوز: "blue", "تم الحضور": "green", ملغي: "red", "لم يحضر": "orange" };
// زيارة من الخادم: تُحمَّل مرة واحدة عند فتح الصفحة (وضع السيرفر)
if (NabdAPI && NabdAPI.isServer() && NabdAPI.session()) {
  NabdAPI.hydrateTable('visits');
}

// ---------- بطاقة الترحيب: تحية حسب الوقت + اسم العيادة + ملخص سطر واحد (تُحدَّث تلقائياً) ----------
// اسم العيادة: تُقرأ من إعدادات الموقع العامة (/api/public/settings) فإن عُدت فارغةُ سقط الاسم النظامي
let publicSettings = null;

// احمل بيانات الإعدادات العامة للموقع من الح backend once per page load
function loadPublicSettings() {
  if (!NabdAPI || !NabdAPI.isServer()) return;
  const r = NabdAPI.request("GET", "/api/public/settings");
  if (r.status === 200 && r.data) {
    publicSettings = r.data;
  } else {
    publicSettings = null;
  }
}
loadPublicSettings();

// اسم العيادة: تُقرأ من إعدادات الموقع العامة فإن عدت فارغة سقط الاسم النظامي
function clinicName() {
  if (publicSettings && publicSettings.name) return publicSettings.name;
  const d = ownDoctor(),
    dr = d && DB.find("doctors", d),
    own = dr && DB.find("clinics", dr.clinic);
  if (own && own.name) return own.name;
  const act = DB.get("clinics").filter((c) => c.active !== false);
  return act.length === 1 ? act[0].name : "نظام العيادات الطبية الإلكترونية";
}
// "موعد واحد" / "موعدان" / "5 مواعيد" / "12 موعداً"
const apptsTxt = (n) =>
  n === 0 ? "لا مواعيد" : n === 1 ? "موعد واحد" : n === 2 ? "موعدان" : n <= 10 ? n + " مواعيد" : n + " موعداً";
function renderWelcome() {
  const now = new Date(),
    h = now.getHours(),
    parts = []; // أجزاء الملخص
  if (can("appointments")) {
    const todays = scopedAppointments().filter((a) => a.date === todayS && a.status !== "ملغي"),
      started = new Set(DB.get("visits").map((v) => String(v.appt))),
      waiting = todays.filter((a) => a.status === "تم الحضور" && !started.has(String(a.id))),
      slow = waiting.some((a) => (waitMin(a) || 0) >= WAIT_MIN);
    parts.push(`<span>${apptsTxt(todays.length)} اليوم</span>`);
    if (waiting.length)
      parts.push(`<span class="w-wait${slow ? " late" : ""}">${waiting.length} ${waiting.length === 1 ? "ينتظر" : "ينتظرون"}</span>`);
  } else if (U.role === "pharmacist") {
    const n = rxAll.filter((r) => [RX_ST.new, RX_ST.part].includes(r.status)).length;
    parts.push(`<span>${n ? n + " وصفات بانتظار الصرف" : "لا وصفات بانتظار الصرف"}</span>`);
  } else if (U.role === "lab") {
    const n = labAll.filter((r) => r.status === LAB_ST.new).length;
    parts.push(`<span>${n ? n + " طلبات جديدة" : "لا طلبات جديدة"}</span>`);
  }
  $("welcome").innerHTML =
    `<div class="w-main"><span class="w-ic" aria-hidden="true">${icon(h >= 18 ? "moon" : "sun", 26)}</span>
    <div class="w-txt">
      <div class="w-hi">${h < 12 ? "صباح الخير" : "مساء الخير"}، ${esc(U.fullName)}</div>
      ${parts.length ? `<div class="w-sum">${parts.join('<i class="w-dot" aria-hidden="true">،</i> ')}</div>` : ""}
      <div class="w-sub">${esc(clinicName())} · ${now.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" })}</div>
    </div></div>
  <span class="role-badge r-${U.role}">${ROLES[U.role].label}</span>`;
}

// الكروت: كل دور يرى ما يخصّه فقط
const appts = scopedAppointments();
const inv = can("invoices") ? DB.get("invoices") : [];
const revenue = inv
  .filter((i) => i.situation !== "ملغية")
  .reduce((s, i) => s + Number(i.net || 0), 0);
const cards = [];
if (can("patients"))
  cards.push([own ? "مرضاي" : "المرضى", scopedPatients().length, "users"]);
if (can("appointments")) {
  cards.push([own ? "مواعيدي" : "المواعيد", appts.length, "calendar"]);
  cards.push([
    "مواعيد اليوم",
    appts.filter((a) => a.date === todayS && a.status !== "ملغي").length,
    "clock",
  ]);
}
if (can("invoices")) {
  cards.push(["الفواتير", inv.length, "receipt"]);
  cards.push(["الإيرادات", revenue, "banknote"]);
}
if (can("manage")) {
  cards.push(["الأطباء", DB.get("doctors").length, "stethoscope"]);
  cards.push(["العيادات", DB.get("clinics").length, "building"]);
}
if (can("users")) cards.push(["المستخدمين", DB.get("users").length, "user"]);
// بطاقات المراحل ب–د حسب الدور (المدير يراها في شاشاتها)
const rxAll = DB.get("rx"),
  labAll = DB.get("labreqs").filter((r) => r.status !== LAB_ST.cancel),
  medsOn = DB.get("medicines").filter((m) => m.active !== false);
if (U.role === "doctor") {
  // Server visits are hydrated into DB.visits at page load (never merged with stale local rows).
  const allVisits = DB.get("visits").filter((v) => v && v.id != null);
  const mineVisits = allVisits.filter(
    (v) => String(v.doctor) === ownDoctor(),
  );
  cards.push([
    "قيد الكشف الآن",
    mineVisits.filter((v) => v.status === VISIT_ST.run).length,
    "activity",
  ]);
  cards.push([
    "نتائج جديدة",
    labAll.filter(
      (r) =>
        r.status === LAB_ST.done && !r.seen && String(r.doctor) === ownDoctor(),
    ).length,
    "flask",
  ]);
}
if (U.role === "pharmacist") {
  cards.push([
    "وصفات بانتظار الصرف",
    rxAll.filter((r) => [RX_ST.new, RX_ST.part].includes(r.status)).length,
    "pill",
  ]);
  cards.push([
    "مخزون منخفض",
    medsOn.filter((m) => medStatus(m).low).length,
    "package",
  ]);
  cards.push([
    "قارب/انتهى",
    medsOn.filter((m) => medStatus(m).soon || medStatus(m).expired).length,
    "alert",
  ]);
}
if (U.role === "lab") {
  cards.push([
    "طلبات جديدة",
    labAll.filter((r) => r.status === LAB_ST.new).length,
    "clock",
  ]);
  cards.push([
    "قيد التنفيذ",
    labAll.filter((r) => r.status === LAB_ST.run).length,
    "flask",
  ]);
  cards.push([
    "مستعجل",
    labAll.filter((r) => r.priority === "مستعجل" && r.status !== LAB_ST.done)
      .length,
    "alert",
  ]);
}

// كل بطاقة تفتح الصفحة المرتبطة بها (إن كان للدور صلاحية فتحها)، وإلا تبقى بطاقة عرض بلا حركة hover
const STAT_LINK = {
  المرضى: "patients.html",
  مرضاي: "patients.html",
  المواعيد: "appointments.html",
  مواعيدي: "appointments.html",
  "مواعيد اليوم": own ? "myday.html" : "appointments.html",
  الفواتير: "invoice.html",
  الإيرادات: canOpen("reports.html") ? "reports.html" : "cashier.html",
  الأطباء: "doctors.html",
  العيادات: "clinics.html",
  المستخدمين: "users.html",
  "قيد الكشف الآن": "myday.html",
  "نتائج جديدة": "myday.html",
  "وصفات بانتظار الصرف": "rx.html",
  "مخزون منخفض": "medicines.html",
  "قارب/انتهى": "medicines.html",
  "طلبات جديدة": "lab.html",
  "قيد التنفيذ": "lab.html",
  مستعجل: "lab.html",
  وصلوا: "appointments.html",
  "في الانتظار": "queue.html",
  متأخرون: "appointments.html",
  "لم يحضروا": "appointments.html",
  "المقبوض اليوم": "cashier.html",
};
// الاستقبال: أرقام اليوم بدل الإجماليات (القيم تُحسب في updateRecStats بعد تعريف حدود التأخر)
if (U.role === "reception") {
  cards.length = 0;
  cards.push(["وصلوا", 0, "users"], ["في الانتظار", 0, "clock"], ["متأخرون", 0, "alert"], ["لم يحضروا", 0, "phone"], ["المقبوض اليوم", 0, "banknote"]);
}
$("stats").hidden = !cards.length;
$("stats").innerHTML = cards
  .map((c) => {
    const h = STAT_LINK[c[0]],
      link = h && canOpen(h),
      inner = `<span class="ic">${icon(c[2])}</span><div class="n" data-to="${c[1]}">0</div><div class="l">${c[0]}</div>`;
    return link
      ? `<a class="stat" href="${h}" data-lbl="${c[0]}">${inner}</a>`
      : `<div class="stat" data-lbl="${c[0]}">${inner}</div>`;
  })
  .join("");
document.querySelectorAll(".stat .n").forEach((el) => {
  if (U.role === "reception") return; // أرقام الاستقبال تُحسب وتتحرك في updateRecStats
  const to = Number(el.dataset.to);
  tween(0, to, 900, (v) => (el.textContent = money(Math.round(v))));
});

// مواعيد اليوم + أزرار الإجراء (وصل / لم يحضر / إلغاء / طباعة الورقة / الفاتورة)
const canStatus = can("appointments.status") && U.role !== "doctor"; // الطبيب يبدأ كشفه من "قائمة اليوم"
const canSlip = can("appointments"),
  canInv = can("invoices"),
  canInvW = can("invoices.write");
const showAct = canStatus || canSlip || canInv;
const pad2 = (n) => String(n).padStart(2, "0");
const nowKeyD = () => {
  const n = new Date();
  return todayS + " " + pad2(n.getHours()) + ":" + pad2(n.getMinutes());
};
const passed = (a) => a.date + " " + (a.time || "00:00") <= nowKeyD();
// حدود التنبيهات (بالدقائق): عدّلها هنا
const LATE_MIN = 10, // موعد مضى عليه هذه المدة ولم يحضر صاحبه
  WAIT_MIN = 20; // مريض حضر وينتظر الطبيب أكثر من هذه المدة
const apptMs = (a) => {
  const [y, m, d] = String(a.date).split("-").map(Number),
    [h, mi] = String(a.time || "00:00").split(":").map(Number);
  return new Date(y, m - 1, d, h || 0, mi || 0).getTime();
};
// دقائق الانتظار منذ الوصول (أو منذ وقت الموعد إن وصل مبكراً). null = وقت الوصول غير مسجّل
const waitMin = (a) => {
  if (!a.arrivedAt) return null;
  const from = Math.max(Date.parse(a.arrivedAt) || 0, apptMs(a));
  return Math.max(0, Math.floor((Date.now() - from) / 60000));
};
const minTxt = (m) => (m >= 60 ? Math.floor(m / 60) + " س" + (m % 60 ? " و " + (m % 60) + " د" : "") : m + " د");
// فاتورة الموعد: فاتورة زيارته، أو فاتورة الكشف المسبقة التي أُنشئت عند تسجيل المريض
const invoiceOf = (a) => apptFeeInvoice(a);
// اتصال + واتساب بجانب اسم المريض (تظهر فقط إن سُمح للدور برؤية الجوال وكان للمريض رقم)
const canMob = fieldAllowed("patient", "mobile");
function contactHtml(a, ctx) {
  if (!canMob) return "";
  const p = DB.find("patients", a.patient);
  if (!p || !p.mobile) return "";
  const tel = String(p.mobile).replace(/[^\d+]/g, ""),
    nm = esc(nameOf("patients", a.patient)),
    wa = waUrl(p.mobile, ctx === "late" ? waLateText(a) : ctx === "book" ? remindText(a) : "");
  if (!tel && !wa) return "";
  return `<span class="row-contact">${tel ? `<a class="rc-b" href="tel:${esc(tel)}" title="اتصال" aria-label="اتصال: ${nm}">${icon("phone", 14)}</a>` : ""}${wa ? `<a class="rc-b wa" href="${esc(wa)}" target="_blank" rel="noopener" title="واتساب" aria-label="واتساب: ${nm}">${icon("whatsapp", 14)}</a>` : ""}</span>`;
}
// الزيارات في وضع الخادم تأتي من DB.visits بعد الترطيب (hydrateTable يستبدل الكاش)
const startedSet = () => new Set(
  DB.get("visits").filter((v) => v && v.appt).map((v) => String(v.appt)),
);
// زر رئيسي واحد حسب الحالة، والباقي في قائمة ⋯
//   محجوز → وصل (أو إكمال التسجيل)   |   حضر / بدأ الكشف / انتهى → الفاتورة
function apptActions(a, started) {
  if (a.status === "ملغي" || a.status === "لم يحضر") return { primary: null, menu: [] };
  const inc = regIncomplete(DB.find("patients", a.patient)),
    inv = canInv ? invoiceOf(a) : null,
    invItem = !canInv ? null
      : inv ? { href: `invoice.html?open=${inv.id}`, ic: "receipt", t: "فتح الفاتورة", cls: "btn-primary" }
      : canInvW ? { href: `invoice.html?newFor=${encodeURIComponent(a.patient)}&doc=${encodeURIComponent(a.doctor)}`, ic: "plus", t: "إنشاء فاتورة", cls: "btn-primary" }
      : null;
  let primary = null;
  const menu = [];
  if (a.status === "محجوز" && !started) {
    if (inc && canStatus && can("patients.write"))
      primary = { href: `patients.html?complete=${encodeURIComponent(a.patient)}`, ic: "edit", t: "إكمال التسجيل", cls: "btn-primary" };
    else if (canStatus && !inc) primary = { act: "ok", t: "وصل", cls: "btn-success" };
  } else primary = invItem;
  if (invItem && invItem !== primary) menu.push(invItem);
  if (!primary && menu.length) primary = menu.shift();
  if (canStatus && !started) {
    if (a.status === "محجوز" && passed(a)) menu.push({ act: "ns", ic: "clock", t: "لم يحضر" });
    menu.push({ act: "cancel", ic: "x", t: "إلغاء", cls: "danger" });
  }
  if (canSlip) menu.push({ href: `apptslip.html?id=${a.id}`, ic: "printer", t: "طباعة ورقة الموعد" });
  return { primary, menu };
}
function actionsOf(a, started) {
  const { primary: p, menu } = apptActions(a, started);
  let out = "";
  if (p)
    out += p.href
      ? `<a class="btn ${p.cls} btn-sm" href="${p.href}">${p.ic ? icon(p.ic, 14) + " " : ""}${p.t}</a>`
      : `<button type="button" class="btn ${p.cls} btn-sm" data-act="${p.act}" data-id="${a.id}">${p.t}</button>`;
  if (menu.length)
    out += `<button type="button" class="btn btn-gray btn-sm ic-only row-more" data-menu="${a.id}" aria-haspopup="menu" aria-expanded="false" title="المزيد" aria-label="المزيد">${icon("more", 14)}</button>`;
  return out;
}
// أرقام اليوم لبطاقات الاستقبال (تتحدث مع كل رسم للجدول)
let recStatsOnce = false;
function updateRecStats() {
  if (U.role !== "reception" || !$("stats")) return;
  const todays = scopedAppointments().filter((a) => a.date === todayS),
    live = todays.filter((a) => a.status !== "ملغي"),
    st = startedSet(),
    now = Date.now(),
    vals = {
      وصلوا: live.filter((a) => a.status === "تم الحضور").length,
      "في الانتظار": live.filter((a) => a.status === "تم الحضور" && !st.has(String(a.id))).length,
      متأخرون: live.filter((a) => a.status === "محجوز" && !st.has(String(a.id)) && Math.floor((now - apptMs(a)) / 60000) >= LATE_MIN).length,
      "لم يحضروا": todays.filter((a) => a.status === "لم يحضر").length,
      "المقبوض اليوم": DB.get("payments").filter((r) => r.dateKey === todayS && !r.void).reduce((x, r) => x + Number(r.amount || 0), 0),
    };
  document.querySelectorAll(".stats .stat").forEach((el) => {
    const v = vals[el.dataset.lbl];
    if (v === undefined) return;
    const n = el.querySelector(".n");
    n.dataset.to = v;
    if (!recStatsOnce) tween(0, v, 800, (x) => (n.textContent = money(Math.round(x))));
    else n.textContent = money(v);
    el.classList.toggle("hot", el.dataset.lbl === "متأخرون" && v > 0);
  });
  recStatsOnce = true;
}
let lastToday = "", docFilter = "", lastChips = "";
function renderChips(all) {
  const box = $("docChips");
  const by = new Map();
  all.forEach((a) => by.set(String(a.doctor), (by.get(String(a.doctor)) || 0) + 1));
  if (docFilter && !by.has(docFilter)) docFilter = ""; // الطبيب لم يعد عنده مواعيد اليوم
  box.hidden = own || by.size < 2; // طبيب واحد: لا حاجة للفلتر
  const html = box.hidden
    ? ""
    : [["", "الكل", all.length], ...[...by].map(([id, n]) => [id, nameOf("doctors", id), n])]
        .map(([id, t, n]) => `<button type="button" class="dfchip" data-doc="${esc(id)}" aria-pressed="${id === docFilter}">${esc(t)} <b>${n}</b></button>`)
        .join("");
  if (html !== lastChips) { box.innerHTML = html; lastChips = html; }
}
// شريط للاستقبال: عدد مرضى الحجز الأونلاين بانتظار إكمال التسجيل
function renderIncStrip() {
  if (!can("patients.write")) return;
  let el = $("incStrip");
  if (!el) { el = document.createElement("div"); el.id = "incStrip"; el.className = "tl-scope inc-bar"; $("todayCard").before(el); }
  const n = DB.get("patients").filter(regIncomplete).length;
  el.hidden = !n;
  el.innerHTML = n ? icon("alert", 15) + " <span>" + n + " مريض من الحجز الأونلاين بانتظار إكمال التسجيل</span> <a class=\"btn btn-primary btn-sm\" href=\"online.html\">عرضهم</a>" : "";
}
function renderToday() {
  const all = scopedAppointments()
    .filter((a) => a.date === todayS)
    .sort((a, b) => a.time.localeCompare(b.time));
  renderChips(all);
  const rows = docFilter ? all.filter((a) => String(a.doctor) === docFilter) : all;
  const visits = DB.get("visits"),
    started = startedSet(),
    doneV = new Set(
      visits.filter((v) => v.status === VISIT_ST.done).map((v) => String(v.appt)),
    ),
    now = Date.now();
  // متأخر: موعد محجوز مضى عليه LATE_MIN دقيقة ولم يبدأ كشفه (نفس شرط شريط التنبيهات)
  const lateMin = (a) => (a.status === "محجوز" && !started.has(String(a.id)) ? Math.floor((now - apptMs(a)) / 60000) : -1);
  // القادم: أول موعد محجوز لم يتأخر بعد
  const nextA = rows.find((a) => a.status === "محجوز" && !started.has(String(a.id)) && lateMin(a) < LATE_MIN);
  const html = rows.length
    ? rows
        .map((a) => {
          const dead = a.status === "ملغي" || a.status === "لم يحضر",
            fin = !dead && doneV.has(String(a.id)),
            late = !dead && lateMin(a) >= LATE_MIN,
            nxt = nextA === a,
            wm = !dead && !fin && a.status === "تم الحضور" && !started.has(String(a.id)) ? waitMin(a) : null,
            ctx = late ? "late" : a.status === "محجوز" ? "book" : "",
            cls = dead ? "row-dead" : fin ? "row-done" : late ? "row-late" : nxt ? "row-next" : "",
            note = nxt
              ? ' <span class="row-tag nx">التالي</span>'
              : late
                ? ` <span class="row-tag lt">متأخر ${minTxt(lateMin(a))}</span>`
                : fin
                  ? ' <span class="row-tag dn">انتهى الكشف</span>'
                  : wm !== null
                    ? ` <span class="row-tag wt${wm >= WAIT_MIN ? " slow" : ""}">${icon("clock", 12)} ينتظر ${minTxt(wm)}</span>`
                    : "";
          return `<tr data-id="${a.id}" class="${cls}"><td>${esc(a.time)}</td><td><div class="pt-cell"><span>${esc(nameOf("patients", a.patient))}${onlineTag(a)}${regIncomplete(DB.find("patients", a.patient)) ? ' <span class="badge inc-reg">تسجيل ناقص</span>' : ""}</span>${fin ? "" : contactHtml(a, ctx)}</div></td><td>${esc(nameOf("doctors", a.doctor))}</td>
     <td><span class="badge ${BADGE[a.status] || "blue"}">${esc(a.status)}</span>${note}</td>${showAct ? `<td><div class="row-act">${actionsOf(a, started.has(String(a.id)))}</div></td>` : ""}</tr>`;
        })
        .join("")
    : emptyRow(showAct ? 5 : 4, "calendar", "لا توجد مواعيد اليوم", "", "", "");
  $("todayActTh").hidden = !showAct;
  renderIncStrip();
  if (html !== lastToday) {
    if (typeof closePop === "function") closePop();
    $("todayRows").innerHTML = html;
    lastToday = html;
  }
  updateRecStats();
}
function refreshHome(flashId) {
  renderToday();
  if (can("appointments")) renderWeek();
  renderWelcome();
  if (typeof renderLive === "function") renderLive();
  if (typeof renderAlerts === "function") renderAlerts();
  const n = scopedAppointments().filter((a) => a.date === todayS && a.status !== "ملغي").length;
  document.querySelectorAll('.stat[data-lbl="مواعيد اليوم"] .n').forEach((el) => {
    el.dataset.to = n;
    el.textContent = money(n);
  });
  const tr = flashId && $("todayRows").querySelector(`tr[data-id="${flashId}"]`);
  if (tr) {
    tr.classList.add("new");
    setTimeout(() => tr.classList.remove("new"), 1500);
  }
}
// تسجيل وصول المريض (من جدول اليوم أو من بحث المريض)
function arriveAppt(a) {
  if (refuseCheckIn(a)) return;   // حجز أونلاين لم يكتمل تسجيله
  const was = { status: a.status, noShowAt: a.noShowAt || null, autoNoShow: !!a.autoNoShow, arrivedAt: a.arrivedAt || null },
    pn = nameOf("patients", a.patient);
  DB.update("appointments", a.id, { status: "تم الحضور", arrivedAt: new Date().toISOString() });
  notifyDoctor(a.doctor, { type: "arrive", text: "وصل المريض " + pn + " (موعد " + a.time + ")", link: "myday.html" });
  refreshHome(a.id);
  printQueueTicket(DB.find("appointments", a.id) || a);   // تذكرة الدور (الرقم + الطبيب)
  toast("سُجّل وصول " + pn, "ok", {
    action: "تراجع", ms: 6000,
    onAction: () => { DB.update("appointments", a.id, was); refreshHome(a.id); if (typeof drawSearch === "function") drawSearch(); },
  });
  if (typeof drawSearch === "function") drawSearch();
}
if (can("appointments")) {
  $("todayCard").hidden = false;
  renderToday();
  $("docChips").onclick = (e) => {
    const b = e.target.closest(".dfchip");
    if (!b) return;
    docFilter = b.dataset.doc;
    renderToday();
  };
  // تنفيذ إجراء على موعد (من الزر الرئيسي أو من قائمة ⋯)
  function doAct(act, id) {
    if (!canStatus) return;
    const a = DB.find("appointments", id);
    if (!a) return;
    const was = { status: a.status, noShowAt: a.noShowAt || null, autoNoShow: !!a.autoNoShow, arrivedAt: a.arrivedAt || null },
      pn = nameOf("patients", a.patient),
      undo = () => ({
        action: "تراجع",
        ms: 6000,
        onAction: () => {
          DB.update("appointments", a.id, was);
          refreshHome(a.id);
        },
      });
    if (act === "ok" && a.status === "محجوز") {
      arriveAppt(a);
    } else if (act === "ns" && a.status === "محجوز") {
      if (!passed(a)) return toast("لم يحن وقت الموعد بعد", "err");
      DB.update("appointments", a.id, { status: "لم يحضر", noShowAt: new Date().toISOString(), autoNoShow: false });
      refreshHome(a.id);
      toast("سُجّل «لم يحضر» — " + pn, "ok", undo());
    } else if (act === "cancel" && a.status !== "ملغي") {
      DB.update("appointments", a.id, { status: "ملغي" });
      refreshHome(a.id);
      const w = DB.get("waitlist").filter((x) => x.status === "منتظر").length;
      toast("أُلغي موعد " + pn + (w ? " — " + w + " في قائمة الانتظار" : ""), "ok", undo());
    }
  }

  // قائمة ⋯ عائمة (خارج الجدول كي لا يقصّها overflow)
  const pop = document.createElement("div");
  pop.className = "row-pop"; pop.setAttribute("role", "menu"); pop.hidden = true;
  document.body.appendChild(pop);
  let popBtn = null;
  window.closePop = function (back) {
    if (pop.hidden) return;
    pop.hidden = true;
    if (popBtn) { popBtn.setAttribute("aria-expanded", "false"); if (back && document.contains(popBtn)) popBtn.focus(); }
    popBtn = null;
  };
  function openPop(btn) {
    const a = DB.find("appointments", btn.dataset.menu);
    if (!a) return;
    const { menu } = apptActions(a, startedSet().has(String(a.id)));
    if (!menu.length) return;
    pop.innerHTML = menu
      .map((m) => m.href
        ? `<a role="menuitem" class="rp-i" href="${m.href}">${icon(m.ic, 15)}<span>${m.t}</span></a>`
        : `<button type="button" role="menuitem" class="rp-i ${m.cls || ""}" data-act="${m.act}" data-id="${a.id}">${icon(m.ic, 15)}<span>${m.t}</span></button>`)
      .join("");
    pop.hidden = false; popBtn = btn; btn.setAttribute("aria-expanded", "true");
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + "px";
    pop.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px";
    pop.querySelector(".rp-i").focus();
  }
  pop.onclick = (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    closePop(); doAct(b.dataset.act, b.dataset.id);
  };
  pop.onkeydown = (e) => {
    const items = [...pop.querySelectorAll(".rp-i")], i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); closePop(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); }
    else if (e.key === "Tab") closePop();
  };
  document.addEventListener("click", (e) => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest(".row-more")) closePop(); });
  addEventListener("scroll", () => closePop(), true);
  addEventListener("resize", () => closePop());

  $("todayRows").onclick = (e) => {
    const m = e.target.closest(".row-more");
    if (m) { const same = popBtn === m; closePop(); if (!same) openPop(m); return; }
    const b = e.target.closest("button[data-act]");
    if (b) doAct(b.dataset.act, b.dataset.id);
  };
}


// ---------- ازدحام الأسبوع: عدد المواعيد لكل يوم / لكل طبيب (اليوم + 6 أيام) ----------
let wkMode = "day";
function renderWeek() {
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; }),
    keys = days.map((d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate())),
    live = scopedAppointments().filter((a) => a.status !== "ملغي" && keys.includes(a.date)),
    fmt = new Intl.DateTimeFormat(window.LANG === "en" ? "en-US" : "ar-EG-u-nu-latn", { weekday: "short" }),
    lbl = (d, i) => (i === 0 ? "اليوم" : fmt.format(d)) + " " + d.getDate();
  const cnt = (k, doc) => live.filter((a) => a.date === k && (doc == null || String(a.doctor) === String(doc))).length;
  $("wkMode").hidden = own;
  if (own) wkMode = "day";
  $("wkMode").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === wkMode));
  let html;
  if (wkMode === "day") {
    const v = keys.map((k) => cnt(k)),
      max = Math.max(1, ...v),
      min = Math.min(...v),
      best = v.indexOf(min); // أول يوم هو الأقل ازدحاماً
    html = `<div class="wk-days">${v
      .map((n, i) => `<div class="wk-d${i === 0 ? " today" : ""}${i === best ? " best" : ""}">
        <span class="wk-n">${n || "فاضي"}</span>
        <span class="wk-bar"><i style="height:${n ? Math.max(8, Math.round((n / max) * 100)) : 3}%"></i></span>
        <span class="wk-l">${esc(lbl(days[i], i))}</span>
        ${i === best ? '<em class="wk-tag">الأنسب للحجز</em>' : ""}</div>`)
      .join("")}</div>`;
  } else {
    const docs = DB.get("doctors").filter((d) => d.active !== false),
      all = live.map((a) => cnt(a.date, a.doctor)),
      max = Math.max(1, ...all);
    html = `<div class="table-wrap"><table class="grid wk-t"><thead><tr><th>الطبيب</th>${days.map((d, i) => `<th>${esc(lbl(d, i))}</th>`).join("")}</tr></thead><tbody>${docs
      .map((d) => `<tr><td>${esc(d.name)}</td>${keys
        .map((k) => { const n = cnt(k, d.id); return `<td class="wk-c${n ? "" : " zero"}" style="--lv:${Math.round((n / max) * 100)}%">${n || "—"}</td>`; })
        .join("")}</tr>`)
      .join("")}</tbody></table></div>`;
  }
  $("wkBody").innerHTML = html;
}
if (can("appointments")) {
  $("weekCard").hidden = false;
  $("wkMode").onclick = (e) => {
    const b = e.target.closest("button[data-m]");
    if (!b) return;
    wkMode = b.dataset.m;
    renderWeek();
  };
  renderWeek();
}

// آخر الفواتير (للأدوار المالية فقط)
if (can("invoices")) {
  $("invCard").hidden = false;
  const last = inv.slice(-5).reverse();
  $("lastInv").innerHTML = last.length
    ? last
        .map(
          (i) =>
            `<tr><td>${i.id}</td><td>${esc(i.date)}</td><td class="pt-name"><div class="pt-wrap"><span class="pt-n">${esc(patName(i.patient))}${isFullName(patName(i.patient)) ? "" : ' <span class="badge warn-name">اسم غير كامل</span>'}</span> <small>ملف #${esc(i.patient)}</small></div></td><td>${money(i.net)}</td><td>${esc(i.situation)}</td></tr>`,
        )
        .join("")
    : emptyRow(
        5,
        "receipt",
        "لا توجد فواتير بعد",
        "ابدأ بإنشاء أول فاتورة",
        "",
        "",
      );
}

// لوحة الصيدلية: وصفات معلّقة + أدوية تحتاج انتباهاً
if (U.role === "pharmacist") {
  const pend = rxAll
    .filter((r) => [RX_ST.new, RX_ST.part].includes(r.status))
    .slice(0, 6);
  const watch = medsOn
    .filter(
      (m) => medStatus(m).low || medStatus(m).soon || medStatus(m).expired,
    )
    .slice(0, 8);
  $("soonCard").innerHTML =
    `<div class="card"><h3>وصفات بانتظار الصرف</h3><div class="table-wrap"><table class="grid"><thead><tr><th>رقم</th><th>المريض</th><th>الأدوية</th><th>الحالة</th></tr></thead><tbody>${
      pend.length
        ? pend
            .map(
              (r) =>
                `<tr><td>${r.id}</td><td>${esc(nameOf("patients", r.patient))}</td><td>${esc(r.items.map((i) => i.name).join("، "))}</td><td><span class="badge ${RX_BADGE[r.status]}">${esc(r.status)}</span></td></tr>`,
            )
            .join("")
        : emptyRow(4, "pill", "لا توجد وصفات معلّقة", "", "", "")
    }</tbody></table></div><div class="actions"><a class="btn btn-primary" href="rx.html">فتح طابور الصرف</a></div></div>
    <div class="card"><h3>أدوية تحتاج انتباهاً</h3><div class="table-wrap"><table class="grid"><thead><tr><th>الدواء</th><th>الكمية</th><th>الانتهاء</th><th>السبب</th></tr></thead><tbody>${
      watch.length
        ? watch
            .map((m) => {
              const s = medStatus(m);
              return `<tr><td>${esc(m.name)} ${esc(m.strength)}</td><td>${m.qty}</td><td>${esc(m.expiry)}</td><td>${[s.expired ? '<span class="badge red">منتهي</span>' : "", s.soon ? '<span class="badge orange">قارب الانتهاء</span>' : "", s.low ? '<span class="badge orange">منخفض</span>' : ""].join(" ")}</td></tr>`;
            })
            .join("")
        : emptyRow(4, "package", "المخزون سليم", "", "", "")
    }</tbody></table></div></div>`;
}
// لوحة المختبر: الطابور الحالي
if (U.role === "lab") {
  const q = labAll
    .filter((r) => r.status !== LAB_ST.done)
    .sort(
      (a, b) =>
        (a.priority === "مستعجل" ? 0 : 1) - (b.priority === "مستعجل" ? 0 : 1),
    )
    .slice(0, 8);
  $("soonCard").innerHTML =
    `<div class="card"><h3>طابور المختبر</h3><div class="table-wrap"><table class="grid"><thead><tr><th>طلب</th><th>المريض</th><th>الفحوصات</th><th>الأولوية</th><th>الحالة</th></tr></thead><tbody>${
      q.length
        ? q
            .map(
              (r) =>
                `<tr><td>${r.id}</td><td>${esc(nameOf("patients", r.patient))}</td><td>${esc(r.items.map((i) => i.name).join("، "))}</td><td>${r.priority === "مستعجل" ? '<span class="badge red">مستعجل</span>' : "عادي"}</td><td><span class="badge ${LAB_BADGE[r.status]}">${esc(r.status)}</span></td></tr>`,
            )
            .join("")
        : emptyRow(5, "flask", "لا توجد طلبات في الطابور", "", "", "")
    }</tbody></table></div><div class="actions"><a class="btn btn-primary" href="lab.html">فتح طلبات المختبر</a></div></div>`;
}
if (U.role === "doctor") {
  const q = queueState(ownDoctor(), todayS);
  $("nextCard").innerHTML = nextQueueHtml(q, can("visit.write"));
  $("nextCard").onclick = async (e) => {
    const b = e.target.closest("[data-start]");
    if (!b) return;
    if (!NabdAPI || !NabdAPI.isServer() || !NabdAPI.session() || !can("visit.write")) {
      toast(NabdAPI && NabdAPI.visitErrorText ? NabdAPI.visitErrorText({ status: 0 }) : "تعذّر الاتصال بالخادم", "err");
      return;
    }
    const a = DB.find("appointments", b.dataset.start);
    if (!a || refuseCheckIn(a)) return;
    try {
      const res = await NabdAPI.request("POST", "/api/visits/start/" + encodeURIComponent(a.id));
      let v = null;
      if (res.status === 409) {
        const code = res.data && res.data.code;
        if (code === "visit_exists") {
          const found = NabdAPI.visitForAppointment(a.id);
          if (!found.visit) { toast(NabdAPI.visitErrorText(found.response), "err"); return; }
          v = found.visit;
        } else {
          toast(NabdAPI.visitErrorText(res), "err");
          return;
        }
      } else if (res.status >= 200 && res.status < 300 && res.data) {
        v = NabdAPI.mapVisit(res.data);
      } else {
        toast(NabdAPI.visitErrorText(res), "err");
        return;
      }
      if (!v) return;
      if (a.status === "محجوز") {
        try {
          DB.update("appointments", a.id, { status: "تم الحضور" });
        } catch (err) {
          // Visit was created; keep going even if the appointment badge refresh failed.
        }
      }
      NabdAPI.hydrateTable("visits");
      location.href = "visit.html?id=" + v.id;
    } catch (e) {
      toast(NabdAPI.visitErrorText({ status: 0, data: null, error: e }), "err");
    }
  };
  const res = labAll
    .filter(
      (r) =>
        r.status === LAB_ST.done && !r.seen && String(r.doctor) === ownDoctor(),
    )
    .slice(0, 5);
  if (res.length)
    $("soonCard").innerHTML =
      `<div class="card"><h3>نتائج مختبر جاهزة</h3><div class="table-wrap"><table class="grid"><thead><tr><th>طلب</th><th>المريض</th><th>الفحوصات</th><th></th></tr></thead><tbody>${res
        .map(
          (r) =>
            `<tr><td>${r.id}</td><td>${esc(nameOf("patients", r.patient))}</td><td>${esc(r.items.map((i) => i.name).join("، "))}</td><td><a class="btn btn-primary btn-sm" href="visit.html?id=${r.visit}#lab">${icon("eye")} عرض</a></td></tr>`,
        )
        .join("")}</tbody></table></div></div>`;
}
// الاستقبال والمدير: من وصل وينتظر الآن + فواتير مفتوحة تحتاج تسوية
function renderLive() {
  if (U.role !== "reception" && U.role !== "admin") return;
  if ($("demoBtn")) return; // بطاقة "تجربة سريعة" معروضة في نفس المكان
  const vs = DB.get("visits");
  const arrived = scopedAppointments()
    .filter((a) => a.date === todayS && a.status === "تم الحضور")
    .sort((a, b) => a.time.localeCompare(b.time));
  const openInv = inv
    .filter((i) => i.situation === "مفتوحة")
    .slice(-5)
    .reverse();
  const stOf = (a) => {
    const v = vs.find((x) => String(x.appt) === String(a.id));
    return !v
      ? '<span class="badge orange">ينتظر الطبيب</span>'
      : v.status === VISIT_ST.run
        ? '<span class="badge blue">عند الطبيب</span>'
        : '<span class="badge green">انتهى</span>';
  };
  // عدّاد الانتظار بجانب اسم المريض (للمنتظر فقط)، أحمر إذا تجاوز WAIT_MIN
  const waitPill = (a) => {
    if (vs.some((x) => String(x.appt) === String(a.id))) return "";
    const m = waitMin(a);
    if (m == null) return "";
    return ` <span class="wait-pill${m >= WAIT_MIN ? " late" : ""}" title="ينتظر منذ ${minTxt(m)}">${icon("clock", 13)}<bdi>${minTxt(m)}</bdi></span>`;
  };
  $("soonCard").innerHTML =
    `<div class="grid-2"><div class="card"><h3>في العيادة الآن <span class="badge">${arrived.length}</span></h3><div class="table-wrap"><table class="grid"><thead><tr><th>الوقت</th><th>المريض</th><th>الطبيب</th><th>الحالة</th></tr></thead><tbody>${
      arrived.length
        ? arrived
            .map(
              (a) =>
                `<tr><td>${esc(a.time)}</td><td>${esc(nameOf("patients", a.patient))}${waitPill(a)}</td><td>${esc(nameOf("doctors", a.doctor))}</td><td>${stOf(a)}</td></tr>`,
            )
            .join("")
        : emptyRow(4, "users", "لا أحد في الانتظار", "", "", "")
    }</tbody></table></div></div>
    ${
      can("invoices")
        ? `<div class="card"><h3>فواتير مفتوحة <span class="badge">${inv.filter((i) => i.situation === "مفتوحة").length}</span></h3><div class="table-wrap"><table class="grid"><thead><tr><th>رقم</th><th>المريض</th><th>الصافي</th><th></th></tr></thead><tbody>${
            openInv.length
              ? openInv
                  .map(
                    (i) =>
                      `<tr><td>${i.id}</td><td class="pt-name"><div class="pt-wrap"><span class="pt-n">${esc(patName(i.patient))}${isFullName(patName(i.patient)) ? "" : ' <span class="badge warn-name">اسم غير كامل</span>'}</span> <small>ملف #${esc(i.patient)}</small></div></td><td>${money(i.net)}</td><td><a class="btn btn-primary btn-sm" href="invoice.html">تسوية</a></td></tr>`,
                  )
                  .join("")
              : emptyRow(4, "receipt", "لا توجد فواتير مفتوحة", "", "", "")
          }</tbody></table></div></div>`
        : ""
    }</div>`;
}
renderLive();
// الاستقبال (من يملك إضافة المرضى): تحميل بيانات تجريبية لتجربة الدورة كاملة. المدير لا يضيف مرضى.
if (can("patients.write") && !DB.get("patients").length) {
  $("soonCard").innerHTML =
    `<div class="card"><h3>تجربة سريعة</h3><p class="muted">لا يوجد مرضى بعد. حمّل 4 مرضى و5 مواعيد لليوم لتجربة الدورة: كشف ← وصفة ← صرف ← فحص ← فاتورة.</p>
    <div class="actions"><button class="btn btn-success" id="demoBtn" type="button">${icon("plus")} تحميل بيانات تجريبية</button></div></div>`;
  $("demoBtn").onclick = () => {
    seedDemoData();
    location.reload();
  };
}
// ---------- مربع البحث الكبير عن مريض (اسم / جوال / رقم ملف) + زر مريض جديد ----------
if (can("patients")) {
  const box = $("pSearch"), inp = $("psIn"), list = $("psList"), clr = $("psX");
  const canNew = can("patients.write"),
    canBook = can("appointments.write"),
    canInvNew = can("invoices.write"),
    canArrive = can("appointments.status") && !ownDoctor(),
    canInvView = can("invoices"),
    seeMobile = fieldAllowed("patient", "mobile"),
    seeTel = fieldAllowed("patient", "tel");
  box.hidden = false;
  $("psIc").innerHTML = icon("search", 24);
  if (canNew) {
    $("psNewRow").hidden = false;
    $("psNew").innerHTML = icon("plus", 18) + " مريض جديد";
  }
  const digits = (x) =>
    String(x == null ? "" : x)
      .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
      .replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 1776)
      .replace(/\D/g, "");
  const ageOf = (b) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(b || "");
    if (!m) return "";
    const n = new Date();
    let a = n.getFullYear() - +m[1];
    if (n.getMonth() + 1 < +m[2] || (n.getMonth() + 1 === +m[2] && n.getDate() < +m[3])) a--;
    return a >= 0 && a < 130 ? a + " سنة" : "";
  };
  function search(q) {
    const raw = q.trim();
    if (!raw) return [];
    const d = digits(raw),
      numeric = /^[#\s\d+\-٠-٩۰-۹]+$/.test(raw),
      toks = norm(raw.replace(/^#/, "")).split(/\s+/).filter(Boolean),
      out = [];
    const refHit = new Set(DB.get("appointments").filter((a) => a.bookingRef && String(a.bookingRef).toLowerCase() === raw.toLowerCase()).map((a) => String(a.patient)));   // البحث برمز الحجز الأونلاين
    scopedPatients().forEach((p) => {
      let sc = refHit.has(String(p.id)) ? 100 : 0;
      const name = norm(p.name || "");
      if (numeric && d) {
        if (String(p.id) === d.replace(/^0+/, "")) sc = Math.max(sc, 100);
        if (d.length >= 3)
          [seeMobile && p.mobile, seeTel && p.tel].forEach((ph) => {
            const pd = digits(ph);
            if (pd && pd.endsWith(d)) sc = Math.max(sc, 80);
            else if (pd && pd.includes(d)) sc = Math.max(sc, 60);
          });
      }
      if (!numeric && toks.length && toks.every((t) => name.includes(t)))
        sc = Math.max(sc, 50 + (name.startsWith(toks[0]) ? 20 : 0) + (name.split(/\s+/).some((w) => w.startsWith(toks[0])) ? 10 : 0));
      if (sc) out.push({ p, sc });
    });
    return out.sort((a, b) => b.sc - a.sc || String(a.p.name).localeCompare(String(b.p.name), "ar"));
  }
  let res = [], act = -1, shown = [];
  const todayOf = () => {
    const m = new Map();
    scopedAppointments()
      .filter((a) => a.date === todayS && a.status !== "ملغي" && a.status !== "لم يحضر")
      .sort((a, b) => a.time.localeCompare(b.time))
      .forEach((a) => { if (!m.has(String(a.patient))) m.set(String(a.patient), a); });
    return m;
  };
  const newHref = (q) => {
    const d = digits(q), phone = d.length >= 7 && /^[\s\d+\-٠-٩۰-۹]+$/.test(q.trim());
    return "patients.html?new=1&" + (phone ? "mobile=" + encodeURIComponent(q.trim()) : "name=" + encodeURIComponent(q.trim()));
  };
  function draw() {
    const q = inp.value;
    clr.hidden = !q;
    if (!q.trim()) { list.hidden = true; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); return; }
    res = search(q);
    shown = res.slice(0, 6);
    if (act >= shown.length) act = shown.length - 1;
    if (act < 0 && shown.length) act = 0;
    const td = todayOf(),
      owed = new Map();
    if (canInvView)
      DB.get("invoices").forEach((i) => {
        if (i.situation === "ملغية") return;
        const r = invRemaining(i);
        if (r > 0) { const k = String(i.patient), o = owed.get(k) || { sum: 0, id: i.id, n: 0 }; o.sum += r; o.n++; owed.set(k, o); }
      });
    const badgesOf = patientBadger();
    let html = shown
      .map(({ p }, i) => {
        const a = td.get(String(p.id)),
          meta = ["ملف #" + p.id, seeMobile && p.mobile, ageOf(p.birth)].filter(Boolean),
          tag = a
            ? a.status === "تم الحضور"
              ? '<span class="badge green">في العيادة</span>'
              : `<span class="badge blue">موعد اليوم ${esc(a.time)}</span>`
            : "";
        return `<li role="option" id="ps-o${i}" class="ps-i${i === act ? " on" : ""}" data-id="${p.id}" aria-selected="${i === act}">
          <span class="ps-av" aria-hidden="true">${esc([...String(p.name || "?")][0])}</span>
          <div class="ps-main"><div class="ps-nm"><b>${highlight(p.name || "", q.replace(/^#/, ""))}</b>${badgesOf(p.id)}</div><small>${meta.map((m) => "<bdi>" + esc(m) + "</bdi>").join(" · ")}</small></div>
          ${tag}
          <span class="ps-acts">
            ${canArrive && a && a.status === "محجوز" ? `<button type="button" class="btn btn-success btn-sm" data-psok="${a.id}">${icon("check", 14)} وصل</button>` : ""}
            ${owed.has(String(p.id)) ? `<a class="btn btn-warn btn-sm" href="invoice.html?open=${owed.get(String(p.id)).id}" title="فواتير غير مسددة: ${owed.get(String(p.id)).n}">${icon("banknote", 14)} سداد ${esc(money(owed.get(String(p.id)).sum))}</a>` : ""}
            <a class="btn btn-primary btn-sm" href="patients.html?file=${p.id}">فتح الملف</a>
            ${canBook ? `<a class="btn btn-gray btn-sm" href="appointments.html?book=${p.id}">${icon("calendar", 14)} حجز</a>` : ""}
            ${canInvNew ? `<a class="btn btn-gray btn-sm" href="invoice.html?newFor=${p.id}">${icon("receipt", 14)} فاتورة</a>` : ""}
          </span></li>`;
      })
      .join("");
    if (!shown.length)
      html = `<li class="ps-empty"><div>${icon("search", 20)}<span>لا يوجد مريض مطابق لـ «${esc(q.trim())}»</span></div>${canNew ? `<a class="btn btn-primary btn-sm" href="${newHref(q)}">${icon("plus", 14)} إضافة «${esc(q.trim())}» كمريض جديد</a>` : ""}</li>`;
    else if (res.length > shown.length)
      html += `<li class="ps-more"><a href="patients.html#find=${encodeURIComponent(q.trim())}">عرض كل النتائج (${res.length})</a></li>`;
    list.innerHTML = html;
    list.hidden = false;
    inp.setAttribute("aria-expanded", "true");
    if (act >= 0) inp.setAttribute("aria-activedescendant", "ps-o" + act); else inp.removeAttribute("aria-activedescendant");
  }
  const openAct = () => { const r = shown[act]; if (r) location.href = "patients.html?file=" + r.p.id; };
  window.drawSearch = () => { if (inp.value.trim()) draw(); };
  inp.addEventListener("input", () => { act = 0; draw(); });
  inp.addEventListener("focus", () => { if (inp.value.trim()) draw(); });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!shown.length) return;
      e.preventDefault();
      act = (act + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
      draw();
      const on = list.querySelector(".on");
      if (on) on.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") { e.preventDefault(); openAct(); }
    else if (e.key === "Escape") { if (inp.value) { inp.value = ""; draw(); } else inp.blur(); }
  });
  list.addEventListener("click", (e) => {
    const ok = e.target.closest("[data-psok]");
    if (ok) { const ap = DB.find("appointments", ok.dataset.psok); if (ap && ap.status === "محجوز") arriveAppt(ap); return; }
    if (e.target.closest("a,button")) return;
    const li = e.target.closest("li.ps-i");
    if (li) location.href = "patients.html?file=" + li.dataset.id;
  });
  list.addEventListener("mousemove", (e) => {
    const li = e.target.closest("li.ps-i");
    if (!li) return;
    const i = shown.findIndex((r) => String(r.p.id) === li.dataset.id);
    if (i >= 0 && i !== act) { act = i; list.querySelectorAll(".ps-i").forEach((x, k) => x.classList.toggle("on", k === i)); inp.setAttribute("aria-activedescendant", "ps-o" + i); }
  });
  clr.onclick = () => { inp.value = ""; draw(); inp.focus(); };
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) { list.hidden = true; inp.setAttribute("aria-expanded", "false"); } });
  // "/" يركّز البحث من أي مكان (إلا أثناء الكتابة في حقل أو وجود نافذة مفتوحة)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, typing = t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName));
    if (typing || document.querySelector(".modal:not([hidden]), .pal:not([hidden])")) return;
    e.preventDefault();
    inp.focus();
    inp.select();
  });
  // على الحاسوب فقط: المؤشر داخل البحث فور فتح الصفحة (على الجوال يظهر الكيبورد بلا داعٍ)
  if (matchMedia("(pointer:fine)").matches && U.role === "reception") inp.focus({ preventScroll: true });
}
// ---------- شريط التنبيهات الذكي (استقبال / مدير): يظهر فقط عند وجود ما يستحق الانتباه ----------
const SNZ_KEY = "clinic_alert_snooze", SNZ_MS = 60 * 60 * 1000;
// Snooze state references alert/patient ids: keep it in sessionStorage so
// it does not persist on a shared clinic browser after the tab closes.
const snzGet = () => { try { return JSON.parse(sessionStorage.getItem(SNZ_KEY)) || {}; } catch (e) { return {}; } };
const snzSet = (o) => { try { sessionStorage.setItem(SNZ_KEY, JSON.stringify(o)); } catch (e) { } };
const dayOfInv = (i) => {
  if (i.dateKey) return i.dateKey;
  const m = String(i.date || "").match(/\d{4}-\d{2}-\d{2}/);
  if (m) return m[0];
  const v = i.visit && DB.find("visits", i.visit);
  return (v && v.date) || "";
};
const ymdOf = (d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
function computeAlerts() {
  const out = [],
    visits = DB.get("visits"),
    started = new Set(visits.map((v) => String(v.appt))),
    now = Date.now(),
    seeMob = fieldAllowed("patient", "mobile"),
    pName = (id) => nameOf("patients", id),
    telOf = (id) => { const p = seeMob && DB.find("patients", id); return p && p.mobile ? String(p.mobile).replace(/[^\d+]/g, "") : ""; },
    mobOf = (id) => { const p = seeMob && DB.find("patients", id); return p && p.mobile ? p.mobile : ""; },
    mine = scopedAppointments(),
    todays = mine.filter((a) => a.date === todayS);

  // 1) مرضى ينتظرون أكثر من WAIT_MIN دقيقة
  const waiting = todays
    .filter((a) => a.status === "تم الحضور" && !started.has(String(a.id)) && waitMin(a) != null && waitMin(a) >= WAIT_MIN)
    .sort((a, b) => waitMin(b) - waitMin(a));
  if (waiting.length)
    out.push({
      id: "wait", lvl: "danger", ic: "clock", n: waiting.length,
      title: "ينتظرون أكثر من " + WAIT_MIN + " دقيقة",
      chips: waiting.map((a) => ({ t: pName(a.patient), s: "ينتظر " + minTxt(waitMin(a)) + " · " + nameOf("doctors", a.doctor) })),
      act: can("queue") ? { href: "queue.html", label: "شاشة الطابور" } : null,
    });

  // 2) موعد تأخر ولم يحضر صاحبه
  const late = todays
    .filter((a) => a.status === "محجوز" && !started.has(String(a.id)) && now - apptMs(a) >= LATE_MIN * 60000)
    .sort((a, b) => apptMs(a) - apptMs(b));
  if (late.length)
    out.push({
      id: "late", lvl: "warn", ic: "alert", n: late.length,
      title: "تأخروا عن موعدهم ولم يصلوا",
      chips: late.map((a) => ({ t: pName(a.patient), s: a.time + " · تأخر " + minTxt(Math.floor((now - apptMs(a)) / 60000)), tel: telOf(a.patient), wa: waUrl(mobOf(a.patient), waLateText(a)) })),
      act: { href: "appointments.html", label: "فتح المواعيد" },
    });

  // 2b) مواعيد الغد التي لم يُذكَّر أصحابها (من الظهر فصاعداً، للاستقبال)
  if (can("appointments.write") && new Date().getHours() >= 12) {
    const tmD = new Date(); tmD.setDate(tmD.getDate() + 1);
    const tm = ymdOf(tmD),
      rem = mine
        .filter((a) => a.date === tm && a.status === "محجوز" && !remindOf(a) && waNumber(mobOf(a.patient)))
        .sort((a, b) => a.time.localeCompare(b.time));
    if (rem.length)
      out.push({
        id: "remind", lvl: "warn", ic: "whatsapp", n: rem.length,
        title: "مواعيد الغد بانتظار التذكير",
        chips: rem.map((a) => ({ t: pName(a.patient), s: a.time + " · " + nameOf("doctors", a.doctor) + (remindPending(a) ? " · بانتظار التأكيد" : a.remindAt ? " · تغيّر الموعد" : ""), wa: waUrl(mobOf(a.patient), remindText(a)), rm: a.id })),
        act: { href: "appointments.html#remind", label: "تذكيرات الغد" },
      });
  }

  // 3) حضروا وليس لهم فاتورة (اليوم وآخر 7 أيام)
  if (can("invoices")) {
    const ago = new Date(); ago.setDate(ago.getDate() - 7);
    const noInv = mine
      .filter((a) => a.status === "تم الحضور" && a.date <= todayS && a.date >= ymdOf(ago) && !invoiceOf(a))
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    if (noInv.length)
      out.push({
        id: "noinv", lvl: "warn", ic: "receipt", n: noInv.length,
        title: "حضروا وليس لهم فاتورة",
        chips: noInv.map((a) => ({
          t: pName(a.patient), s: (a.date === todayS ? "" : a.date + " · ") + a.time,
          href: can("invoices.write") ? "invoice.html?newFor=" + encodeURIComponent(a.patient) + "&doc=" + encodeURIComponent(a.doctor) : "",
          hl: "إنشاء فاتورة",
        })),
        act: { href: "invoice.html", label: "الفواتير" },
      });

    // 4) فواتير غير مسدّدة: من أنهى كشفه اليوم + ما تأخر من أيام سابقة
    const live = DB.get("invoices").filter((i) => i.situation !== "ملغية" && invRemaining(i) > 0),
      doneToday = new Set(visits.filter((v) => v.date === todayS && v.status === VISIT_ST.done).map((v) => String(v.id))),
      a1 = live.filter((i) => i.visit && doneToday.has(String(i.visit))),
      a2 = live.filter((i) => dayOfInv(i) && dayOfInv(i) < todayS);
    const rows = [...a1, ...a2.filter((i) => !a1.includes(i))];
    if (rows.length) {
      const total = rows.reduce((t, i) => t + invRemaining(i), 0);
      out.push({
        id: "unpaid", lvl: "warn", ic: "banknote", n: rows.length,
        title: "فواتير غير مسدّدة", sub: "المتبقي " + money(total),
        chips: rows.map((i) => ({
          t: patName(i.patient), s: money(invRemaining(i)) + " · " + (a1.includes(i) ? "أنهى الكشف" : "من " + dayOfInv(i)), href: "invoice.html?open=" + i.id,
        })),
        act: { href: "invoice.html", label: "فتح الفواتير" },
      });
    }
  }

  // 5) صندوق يوم سابق لم يُقفل
  if (can("cash")) {
    const open = ["payments", "refunds", "expenses"].flatMap((t) =>
      DB.get(t).filter((r) => !r.closeId && !r.void && r.dateKey && r.dateKey < todayS));
    if (open.length) {
      const first = open.map((r) => r.dateKey).sort()[0], y = new Date(); y.setDate(y.getDate() - 1);
      out.push({
        id: "cash", lvl: "danger", ic: "lock", n: open.length, hideN: true,
        title: first === ymdOf(y) ? "صندوق أمس لم يُقفل" : "صندوق " + first + " لم يُقفل",
        sub: open.length + " حركة مالية مفتوحة من أيام سابقة",
        chips: [],
        act: { href: "cashier.html", label: can("cash.write") ? "افتح الصندوق" : "عرض الصندوق" },
      });
    }
  }
  const rank = { danger: 0, warn: 1 };
  return out.sort((a, b) => rank[a.lvl] - rank[b.lvl]);
}
// التواريخ داخل نص عربي: تُعزل حتى لا ينعكس ترتيبها (2026-10-31 ← 31-10-2026)
const ltrDates = (t) => String(t == null ? "" : t).replace(/\d{4}-\d{2}-\d{2}/g, (m) => "\u2066" + m + "\u2069");
function renderAlerts() {
  const box = $("alerts");
  if (!box || (U.role !== "reception" && U.role !== "admin")) return;
  const snz = snzGet(), now = Date.now(), MAXC = 4;
  const list = computeAlerts().filter((a) => !(snz[a.id] && snz[a.id].until > now && a.n <= snz[a.id].n));
  box.hidden = !list.length;
  box.innerHTML = list
    .map((a) => {
      const chips = a.chips.slice(0, MAXC).map((c) => {
        const body = `<b>${esc(c.t || "—")}</b>${c.s ? ` <small>${esc(ltrDates(c.s))}</small>` : ""}`;
        return `<span class="al-chip">${c.href ? `<a class="al-lnk" href="${c.href}">${body}${c.hl ? ` <em>${esc(c.hl)}</em>` : ""}</a>` : body}${c.tel ? ` <a class="al-tel" href="tel:${esc(c.tel)}" title="اتصال" aria-label="اتصال بـ ${esc(c.t)}">${icon("phone", 14)}</a>` : ""}${c.wa ? ` <a class="al-wa" href="${esc(c.wa)}" target="_blank" rel="noopener" data-rm="${esc(c.rm || "")}" title="تذكير واتساب" aria-label="واتساب ${esc(c.t)}">${icon("whatsapp", 14)}</a>` : ""}</span>`;
      });
      if (a.chips.length > MAXC) chips.push(`<span class="al-chip more">+${a.chips.length - MAXC} آخرين</span>`);
      return `<div class="al al-${a.lvl}" data-id="${a.id}" data-n="${a.n}">
        <span class="al-ic">${icon(a.ic, 20)}</span>
        <div class="al-body"><div class="al-h"><b>${esc(ltrDates(a.title))}</b>${a.hideN ? "" : ` <span class="al-n">${a.n}</span>`}${a.sub ? ` <small>${esc(ltrDates(a.sub))}</small>` : ""}</div>${chips.length ? `<div class="al-chips">${chips.join("")}</div>` : ""}</div>
        ${a.act ? `<a class="btn btn-gray btn-sm al-act" href="${a.act.href}">${esc(a.act.label)}</a>` : ""}
        <button type="button" class="al-x" aria-label="إخفاء لمدة ساعة" title="إخفاء لمدة ساعة">${icon("x", 16)}</button></div>`;
    })
    .join("");
}
$("alerts").onclick = (e) => {
  const w = e.target.closest(".al-wa[data-rm]");
  if (w && w.dataset.rm) { setTimeout(() => markRemindOpened(w.dataset.rm, renderAlerts), 200); return; }
  const b = e.target.closest(".al-x");
  if (!b) return;
  const al = b.closest(".al"), snz = snzGet();
  snz[al.dataset.id] = { until: Date.now() + SNZ_MS, n: +al.dataset.n };
  snzSet(snz);
  renderAlerts();
  toast("أُخفي التنبيه لمدة ساعة (يعود إن زاد العدد)", "ok", { action: "تراجع", ms: 5000, onAction: () => { const z = snzGet(); delete z[al.dataset.id]; snzSet(z); renderAlerts(); } });
};
renderAlerts();
const tick = () => { if (can("appointments")) { renderToday(); renderWeek(); } renderWelcome(); renderLive(); renderAlerts(); };
setInterval(() => { if (!document.hidden) tick(); }, 30000); // الأوقات (الانتظار/التأخر/التحية) تتغيّر مع مرور الدقائق
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
// روابط سريعة حسب الدور
const QUICK = {
  admin: [
    ["appointments.html", "calendar", "المواعيد"],
    ["patients.html", "users", "المرضى"],
    ["invoice.html", "receipt", "الفواتير"],
    ["users.html", "user", "المستخدمين"],
  ],
  reception: [
    ["appointments.html", "calendar", "حجز موعد"],
    ["queue.html", "clock", "شاشة الطابور"],
    ["invoice.html", "receipt", "الفواتير"],
    ["daily.html", "clipboard", "ملخص اليوم"],
  ],
  doctor: [
    ["myday.html", "clipboard", "قائمة اليوم"],
    ["tasks.html", "list", "مهامي وملاحظاتي"],
    ["templates.html", "file-text", "قوالب الكشف"],
    ["appointments.html", "calendar", "مواعيدي"],
    ["patients.html", "users", "مرضاي"],
  ],
  pharmacist: [
    ["rx.html", "pill", "طابور الصرف"],
    ["medicines.html", "package", "المخزون"],
  ],
  purchasing: [
    ["purchases.html", "cart", "المشتريات"],
    ["supplies.html", "box", "اللوازم"],
    ["suppliers.html", "truck", "الموردون"],
  ],
  lab: [
    ["lab.html", "flask", "طلبات المختبر"],
    ["labtests.html", "list", "كتالوج الفحوصات"],
  ],
};
$("quick").innerHTML = (QUICK[U.role] || [])
  .filter((q) => canOpen(q[0]))
  .map(
    (q) => `<a class="qa" href="${q[0]}"><span>${icon(q[1])}</span>${q[2]}</a>`,
  )
  .join("");
$("quick").hidden = !$("quick").children.length;
renderWelcome();
if (typeof renderPublicSections === "function") renderPublicSections();
if (typeof renderReviews === "function") renderReviews();
renderChatbot();
//
//Chatbot clinic-first responder: safe fallback when AI disabled/unreachable
function renderChatbot() {
  if (!NabdAPI || !NabdAPI.isServer()) return;
  const container = $("chatbotWidget");
  if (!container) return;
  // Load AI config from settings
  const aiEnabled = publicSettings && publicSettings.ai_enabled;
  const aiBaseUrl = publicSettings && publicSettings.ai_base_url;
  const aiKeyExists = publicSettings && publicSettings.hasApiKey;
  // Build fallback data from settings
  const clinicName = publicSettings && publicSettings.name || '';
  const clinicPhone = publicSettings && publicSettings.contact_phone || '';
  const clinicWhatsApp = publicSettings && publicSettings.whatsapp || '';
  const clinicAddress = publicSettings && publicSettings.address_ar || '';
  const clinicHours = publicSettings && publicSettings.hours_ar || '';
  const clinicEmergencyHours = publicSettings && publicSettings.emergency_hours_ar || '';
  const clinicMapUrl = publicSettings && publicSettings.map_url || '';
  const avgRating = publicSettings && publicSettings.ai_enabled ? Number(publicSettings.average_rating || 0) : 0;
  const publicReviewCount = Number((publicSettings && publicSettings.total_reviews) || 0);
  let html = [];
  // If AI is configured and enabled, attempt a quick health check
  if (aiEnabled && aiBaseUrl && aiKeyExists) {
    // Simple reachability: probe the base URL health
    try {
      const probe = NabdAPI.request('GET', aiBaseUrl.replace(/\/[^/]*$/, '/health') || '');
      if (probe.status !== 200) {
        aiEnabled = false; // unreachable
      }
    } catch (e) {
      aiEnabled = false;
    }
  }
  // Clinic‑data‑first responses (always available, no AI needed)
  // Clinic settings are admin-entered text rendered via innerHTML below:
  // escape every value, and only allow http(s) for the map link.
  const safeMapUrl = safeHttpUrl(clinicMapUrl);
  const fallbackResponses = {
    hours: `${escapeHtml(clinicHours)} (إلى ${escapeHtml(clinicEmergencyHours)})`,
    location: `${escapeHtml(clinicAddress)}${safeMapUrl ? ` <a class="chatbot-link" href="${escapeHtml(safeMapUrl)}" target="_blank" rel="noopener">عرض الخريطة</a>` : ""}`,
    phone: `${clinicPhone ? `اتصال: ${escapeHtml(clinicPhone)}` : ""}${clinicWhatsApp ? ` واتساب: ${escapeHtml(clinicWhatsApp)}` : ""}`,
    services: 'خدمات العيادات العامة، الباطنية، الأسنان، الأطفال، التحليلات، الأشعة',
    reviews: `متوسط التقييم: ${avgRating.toFixed(1)} من 5 نجمات (based on ${publicReviewCount} مراجعة approved)`,
  };
  // Render UI
  html.push('<div id="chatbotWidget" style="direction: rtl; padding: 20px; border: 1px solid #ddd; border-radius: 8px; margin-top: 10px;">');
  html.push('<h3 style="margin-top: 0;">مساعد العيادات الطبية</h3>');
  // Show AI status
  if (aiEnabled && aiBaseUrl && aiKeyExists) {
    html.push('<p style="margin: 8px 0; color: #2e7d32;">الذكاء الاصطناعي مفعل ومستطيع</p>');
  } else {
    html.push('<p style="margin: 8px 0; color: #c62828;">الذكاء الاصطناعي معطل أو غير متاح</p>');
  }
  // Quick links to clinic data
  html.push('<div style="margin: 10px 0;">');
  html.push('<button class="chatbot-btn" onclick="askChatbot(\'hours\')">ساعات العمل</button>');
  html.push('<button class="chatbot-btn" onclick="askChatbot(\'location\')">الموقع والموقع على الخريطة</button>');
  html.push('<button class="chatbot-btn" onclick="askChatbot(\'services\')">الخدمات</button>');
  html.push('<button class="chatbot-btn" onclick="askChatbot(\'contact\')">اتصال واتساب</button>');
  html.push('</div>');
  // Response area
  html.push('<div id="chatbotResponse" style="margin-top: 15px; min-height: 40px; border-top: 1px solid #eee; padding-top: 10px;"></div>');
  html.push('</div>');
  container.innerHTML = html.join('');
  // Add click handlers for fallback responses
  window.askChatbot = function(topic) {
    const resp = document.getElementById('chatbotResponse');
    if (!resp) return;
    resp.innerHTML = ''; // clear previous
    switch (topic) {
      case 'hours':
        resp.innerHTML = `<p><strong>ساعات العمل:</strong> ${fallbackResponses.hours}</p>`;
        break;
      case 'location':
        resp.innerHTML = `<p><strong>الموقع:</strong> ${fallbackResponses.location}</p>`;
        break;
      case 'services':
        resp.innerHTML = `<p><strong>الخدمات:</strong> ${fallbackResponses.services}</p>`;
        break;
      case 'contact':
        resp.innerHTML = `<p><strong>اتصال واتساب:</strong> ${fallbackResponses.phone}</p>`;
        break;
    }
  };
}
// Load chatbot on page load
document.addEventListener('DOMContentLoaded', renderChatbot);
