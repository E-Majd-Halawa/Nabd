"use strict";
/* ==========================================================
   timeline.js  –  الخط الزمني للمريض
   يجمع في صفحة واحدة: الزيارات + الوصفات + طلبات الفحص ونتائجها
   (+ المواعيد القادمة) مرتّبة زمنياً مع فلترة وبحث وطي/توسيع.
   الخصوصية: الطبيب يرى مرضاه وزياراته هو فقط، والمدير يرى الكل.
   ========================================================== */

// الصفحة تتبع قائمة «المرضى»؛ الصلاحية الفعلية 'timeline' تُفحص هنا
buildLayout("patients.html", "الخط الزمني للمريض");
if (!can("timeline")) {
  showDenied();
  throw new Error("HALT");
}

const OWN = ownDoctor();
const PID = new URLSearchParams(location.search).get("id");
const PATS = scopedPatients();
const P = PID ? PATS.find((p) => String(p.id) === String(PID)) : null;

const EV = {
  visit: { icon: "stethoscope", label: "زيارة" },
  rx: { icon: "pill", label: "وصفة" },
  lab: { icon: "flask", label: "فحص مخبري" },
  doc: { icon: "file-text", label: "شهادة / تقرير" },
};
const VITALS = [
  ["bp", "الضغط", ""],
  ["pulse", "النبض", window.LANG === "en" ? " bpm" : " د"],
  ["temp", "الحرارة", "°"],
  ["weight", "الوزن", window.LANG === "en" ? " kg" : " كغ"],
  ["spo2", "الأكسجة", "%"],
];

const state = { k: "all", q: "", order: "desc" };
const collapsed = new Set(); // مفاتيح الأحداث المطوية (تبقى بعد إعادة الرسم)

/* ---------- الهيكل: اختيار المريض + المحتوى ---------- */
$("content").innerHTML = `
  <div class="card no-print"><div class="tl-pick">
    <div class="form-group" style="margin:0;flex:1;min-width:240px"><label>المريض</label><select class="form-control" id="tPat"></select></div>
    <a class="btn btn-gray" href="patients.html">${icon("users")} قائمة المرضى</a>
  </div></div>
  <div id="tBody"></div>`;
$("tPat").innerHTML =
  '<option value="">-- اختر المريض --</option>' +
  PATS.map(
    (p) =>
      `<option value="${esc(p.id)}">${esc(p.name)}${p.mobile ? " — " + esc(p.mobile) : ""}</option>`,
  ).join("");
if (P) $("tPat").value = P.id;
combobox($("tPat"));
$("tPat").onchange = () => {
  if ($("tPat").value) location.href = "timeline.html?id=" + $("tPat").value;
};

/* ---------- أدوات صغيرة ---------- */
const toTs = (iso, date) => {
  const t = Date.parse(iso || "");
  if (!isNaN(t)) return t;
  const d = Date.parse((date || "") + "T09:00:00");
  return isNaN(d) ? 0 : d;
};
const L = "ar-EG-u-nu-latn";
const fmtDay = (t) =>
  new Date(t).toLocaleDateString(L, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const fmtTime = (t) =>
  new Date(t).toLocaleTimeString(L, { hour: "2-digit", minute: "2-digit" });
const monthKey = (t) => {
  const d = new Date(t);
  return d.getFullYear() + "-" + d.getMonth();
};
const monthLabel = (t) =>
  new Date(t).toLocaleDateString(L, { month: "long", year: "numeric" });
const kv = (label, val) =>
  val
    ? `<div class="tl-row"><span>${label}</span><div>${esc(val).replace(/\n/g, "<br>")}</div></div>`
    : "";
const short = (s, n) => {
  s = String(s || "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
};

/* ---------- بناء الأحداث من الجداول ---------- */
const mine = (r) => OWN == null || String(r.doctor) === OWN;
function buildEvents() {
  const sid = String(P.id),
    out = [];

  DB.get("visits")
    .filter((v) => String(v.patient) === sid && mine(v))
    .forEach((v) => {
      const t = toTs(v.started, v.date),
        vt = v.vitals || {};
      const chips = VITALS.filter(([k]) => vt[k])
        .map(
          ([k, l, u]) =>
            `<span class="tl-chip"><span>${l}</span><b>${esc(vt[k])}${u}</b></span>`,
        )
        .join("");
      const done = v.status === VISIT_ST.done;
      out.push({
        k: "visit",
        id: v.id,
        t,
        hasTime: !!v.started,
        doctor: nameOf("doctors", v.doctor),
        title: "زيارة طبية",
        badge: `<span class="badge ${done ? "green" : "orange"}">${esc(v.status)}</span>`,
        sum: v.diagnosis || v.complaint || "بدون تشخيص بعد",
        body:
          kv("الشكوى", v.complaint) +
          kv("التشخيص", v.diagnosis) +
          kv("التاريخ المرضي", v.history) +
          (chips ? `<div class="tl-row"><span>العلامات الحيوية</span><div class="tl-chips">${chips}</div></div>` : "") +
          kv("ملاحظات الطبيب", v.notes) +
          kv("موعد المتابعة", v.followUp) +
          (can("visit")
            ? `<div class="tl-links no-print"><a class="btn btn-gray btn-sm" href="visit.html?id=${v.id}">${icon("file-text", 14)} فتح الكشف</a></div>`
            : ""),
        text: [v.complaint, v.diagnosis, v.history, v.notes, v.followUp, nameOf("doctors", v.doctor)].join(" "),
      });
    });

  DB.get("rx")
    .filter((r) => String(r.patient) === sid && mine(r))
    .forEach((r) => {
      const t = toTs(r.created, r.date),
        sent = r.status !== RX_ST.new && r.status !== RX_ST.cancel;
      const lis = (r.items || [])
        .map(
          (i) =>
            `<li><b>${esc(i.name)} ${esc(i.strength)}</b><span class="tl-dim"> — ${esc(i.units)} × ${esc(i.freq)} · ${esc(i.days)} يوم · الكمية ${esc(i.qty)}${sent ? " (صُرف " + esc(i.dispensed) + ")" : ""}</span>${i.note ? `<div class="tl-dim">${esc(i.note)}</div>` : ""}</li>`,
        )
        .join("");
      out.push({
        k: "rx",
        id: r.id,
        t,
        hasTime: !!r.created,
        doctor: nameOf("doctors", r.doctor),
        title: "وصفة طبية #" + r.id,
        badge: `<span class="badge ${RX_BADGE[r.status] || "blue"}">${esc(r.status)}</span>`,
        visit: r.visit,
        sum: (r.items || []).map((i) => i.name).join("، "),
        body:
          `<ul class="tl-list">${lis}</ul>` +
          (r.dispensedAt
            ? `<div class="tl-dim">صرفها: ${esc(r.dispensedBy || "")} — ${esc(fmtDay(Date.parse(r.dispensedAt)))}</div>`
            : "") +
          (can("rx.print")
            ? `<div class="tl-links no-print"><a class="btn btn-gray btn-sm" href="rxprint.html?id=${r.id}">${icon("printer", 14)} طباعة الوصفة</a></div>`
            : ""),
        text: (r.items || []).map((i) => i.name + " " + (i.note || "")).join(" "),
      });
    });

  DB.get("labreqs")
    .filter((r) => String(r.patient) === sid && mine(r))
    .forEach((r) => {
      const t = toTs(r.created, r.date),
        done = r.status === LAB_ST.done;
      const items = r.items || [];
      const abn = done ? items.filter((i) => i.flag === "H" || i.flag === "L").length : 0;
      const table = done
        ? `<div class="tl-tw"><table class="tl-lab"><thead><tr><th>الفحص</th><th>النتيجة</th><th>المدى الطبيعي</th><th>التقييم</th></tr></thead><tbody>${items
            .map(
              (i) =>
                `<tr class="${i.flag === "H" || i.flag === "L" ? "abn" : ""}"><td>${esc(i.name)}</td><td><b>${esc(i.result)}</b> <span class="tl-dim">${esc(i.unit)}</span></td><td>${esc(rangeText(i))}</td><td>${flagHtml(i.flag)}</td></tr>`,
            )
            .join("")}</tbody></table></div>`
        : `<ul class="tl-list">${items.map((i) => `<li>${esc(i.name)}</li>`).join("")}</ul><div class="tl-dim">${esc(r.status)} — النتائج لم تُعتمد بعد</div>`;
      out.push({
        k: "lab",
        id: r.id,
        t,
        hasTime: !!r.created,
        doctor: nameOf("doctors", r.doctor),
        title: "طلب فحص #" + r.id,
        badge:
          `<span class="badge ${LAB_BADGE[r.status] || "blue"}">${esc(r.status)}</span>` +
          (r.priority === "مستعجل" ? ' <span class="badge red">مستعجل</span>' : "") +
          (abn ? ` <span class="badge orange">${abn} خارج المدى</span>` : ""),
        visit: r.visit,
        abn,
        sum: items.map((i) => i.name).join("، "),
        body:
          kv("معلومات سريرية", r.clinical) +
          table +
          (done
            ? `<div class="tl-dim">اعتمدها: ${esc(r.doneBy || "")} — ${esc(fmtDay(Date.parse(r.doneAt)))}</div>`
            : "") +
          (done && can("lab.print")
            ? `<div class="tl-links no-print"><a class="btn btn-gray btn-sm" href="labprint.html?id=${r.id}">${icon("printer", 14)} طباعة التقرير</a></div>`
            : ""),
        text: items.map((i) => i.name + " " + (i.result || "")).join(" ") + " " + (r.clinical || ""),
      });
    });

  DB.get("docs")
    .filter((r) => String(r.patient) === sid && mine(r))
    .forEach((r) => {
      const T = DOC_TYPES[r.type];
      if (!T) return;
      const off = r.status === DOC_ST.cancel;
      out.push({
        k: "doc",
        id: r.id,
        t: toTs(r.created, r.date),
        hasTime: !!r.created,
        doctor: nameOf("doctors", r.doctor),
        title: T.label + " #" + r.id,
        badge: `<span class="badge ${DOC_BADGE[r.status] || "blue"}">${esc(r.status)}</span>`,
        visit: r.visit,
        sum: docSummary(r),
        body:
          kv("التفاصيل", docSummary(r)) +
          (r.type === "referral" ? kv("سبب التحويل", r.reason) + kv("الملخص السريري", r.summary) : "") +
          (r.type === "cert" ? kv("نص الشهادة", r.text) : "") +
          (r.type === "sick" ? kv("ملاحظات", r.note) : "") +
          (r.dx && fieldAllowed("visit", "diagnosis") ? kv("التشخيص (مُدرج في المستند)", r.dx) : "") +
          (!off && can("doc.print")
            ? `<div class="tl-links no-print"><a class="btn btn-gray btn-sm" href="docprint.html?id=${r.id}">${icon("printer", 14)} طباعة ${T.label}</a></div>`
            : ""),
        text: [T.label, docSummary(r), r.reason, r.text, r.note].join(" "),
      });
    });

  return out;
}

/* ---------- القادمة: مواعيد محجوزة + موعد متابعة ---------- */
function upcomingHtml(events) {
  const td = today(),
    sid = String(P.id);
  const visits = DB.get("visits");
  const appts = DB.get("appointments")
    .filter(
      (a) =>
        String(a.patient) === sid &&
        a.date >= td &&
        !apptInactive(a.status) &&
        mine(a) &&
        !visits.some((v) => String(v.appt) === String(a.id)),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const items = appts.map(
    (a) =>
      `<li>${icon("calendar", 15)}<b>${esc(a.date)}</b> ${esc(a.time || "")} <span class="tl-dim">— ${esc(nameOf("doctors", a.doctor))} · ${esc(a.status)}</span></li>`,
  );
  const lastV = events
    .filter((e) => e.k === "visit")
    .sort((a, b) => b.t - a.t)[0];
  const fu = lastV && DB.find("visits", lastV.id).followUp;
  if (fu && fu >= td)
    items.push(
      `<li>${icon("clock", 15)}<b>${esc(fu)}</b> <span class="tl-dim">— موعد متابعة حدّده الطبيب</span></li>`,
    );
  return items.length
    ? `<div class="card tl-up"><h3>${icon("calendar")} القادمة</h3><ul class="tl-list">${items.join("")}</ul></div>`
    : "";
}

/* ---------- الملخص ---------- */
function summaryHtml(events) {
  const c = (k) => events.filter((e) => e.k === k).length;
  const abn = events.reduce((s, e) => s + (e.abn || 0), 0);
  const lastV = events.filter((e) => e.k === "visit").sort((a, b) => b.t - a.t)[0];
  const vt = lastV ? (DB.find("visits", lastV.id).vitals || {}) : {};
  const vitals = VITALS.filter(([k]) => vt[k])
    .map(([k, l, u]) => `<span class="tl-chip"><span>${l}</span><b>${esc(vt[k])}${u}</b></span>`)
    .join("");
  const tile = (n, l, ic, cls) =>
    `<div class="tl-tile ${cls || ""}"><span class="tl-ti">${icon(ic)}</span><div><b>${n}</b><span>${l}</span></div></div>`;
  return `<div class="tl-tiles">${tile(c("visit"), "زيارات", "stethoscope", "t-visit")}${tile(c("rx"), "وصفات", "pill", "t-rx")}${tile(c("lab"), "طلبات فحص", "flask", "t-lab")}${tile(c("doc"), "شهادات وتقارير", "file-text", "t-doc")}${tile(abn, "نتائج خارج المدى", "alert", abn ? "t-bad" : "")}</div>
    ${vitals ? `<div class="card tl-last"><h3 style="margin-bottom:8px">آخر علامات حيوية <span class="tl-dim">· ${esc(fmtDay(lastV.t))}</span></h3><div class="tl-chips">${vitals}</div></div>` : ""}`;
}

/* ---------- الرسم ---------- */
function evHtml(e) {
  const key = e.k + e.id,
    meta = EV[e.k],
    off = collapsed.has(key);
  const when = fmtDay(e.t) + (e.hasTime ? " · " + fmtTime(e.t) : "");
  return `<article class="tl-ev tl-${e.k}${off ? " collapsed" : ""}" id="ev-${key}" data-key="${key}">
    <span class="tl-dot">${icon(meta.icon)}</span>
    <div class="tl-card">
      <div class="tl-h" data-toggle="${key}" role="button" tabindex="0" aria-expanded="${!off}">
        <div class="tl-ht"><div class="tl-t"><b>${esc(e.title)}</b> ${e.badge}</div>
          <div class="tl-m">${esc(when)}${e.doctor ? " · " + esc(e.doctor) : ""}${e.visit ? ` · <a href="visit.html?id=${esc(e.visit)}" class="tl-vlink" data-goto="visit${e.visit}">زيارة #${esc(e.visit)}</a>` : ""}</div>
          <div class="tl-s">${esc(short(e.sum, 110))}</div></div>
        <span class="tl-x">${icon("chevron-down", 18)}</span>
      </div>
      <div class="tl-b">${e.body}</div>
    </div></article>`;
}

function render() {
  if (!P) {
    $("tBody").innerHTML = stateBlock(
      PID ? "lock" : "users",
      PID ? "المريض غير متاح" : "اختر مريضاً لعرض خطّه الزمني",
      PID
        ? "المريض غير موجود أو ليس من مرضاك"
        : "ابحث بالاسم أو رقم الجوال من القائمة أعلاه",
    );
    hydrateIcons($("tBody"));
    return;
  }
  const all = buildEvents();
  const q = norm(state.q);
  let list = all
    .filter((e) => state.k === "all" || e.k === state.k)
    .filter((e) => !q || norm(e.title + " " + e.text + " " + e.sum).includes(q))
    .sort((a, b) => (state.order === "desc" ? b.t - a.t : a.t - b.t));

  const cnt = (k) => (k === "all" ? all.length : all.filter((e) => e.k === k).length);
  const seg = [["all", "الكل", "list"], ["visit", "الزيارات", "stethoscope"], ["rx", "الوصفات", "pill"], ["lab", "الفحوصات", "flask"], ["doc", "الشهادات والتقارير", "file-text"]]
    .map(
      ([k, l, ic]) =>
        `<button type="button" data-k="${k}" class="${state.k === k ? "on" : ""}">${icon(ic)} ${l} <span class="tab-n">${cnt(k)}</span></button>`,
    )
    .join("");

  let last = "",
    rows = "";
  list.forEach((e) => {
    const mk = monthKey(e.t);
    if (mk !== last) {
      rows += `<div class="tl-month">${esc(monthLabel(e.t))}</div>`;
      last = mk;
    }
    rows += evHtml(e);
  });

  $("tBody").innerHTML = `
    <div class="card">${patientCard(P.id)}</div>
    ${OWN != null ? `<div class="tl-scope no-print">${icon("lock", 15)} يعرض هذا الخط سجلّك أنت فقط مع هذا المريض. زيارات ووصفات وفحوصات الأطباء الآخرين لا تظهر لك.</div>` : ""}
    ${summaryHtml(all)}
    ${upcomingHtml(all)}
    <div class="card no-print tl-tools">
      <div class="seg" id="tSeg" role="tablist">${seg}</div>
      <input class="form-control search" id="tQ" placeholder="بحث في السجل (تشخيص، دواء، فحص...)" value="${esc(state.q)}">
      <button class="btn btn-gray btn-sm" type="button" id="tOrder">${icon("clock", 14)} ${state.order === "desc" ? "الأحدث أولاً" : "الأقدم أولاً"}</button>
      <button class="btn btn-gray btn-sm" type="button" id="tFold">${icon("list", 14)} طي / توسيع الكل</button>
      <button class="btn btn-primary btn-sm" type="button" id="tPrint">${icon("printer", 14)} طباعة</button>
    </div>
    ${
      all.length
        ? list.length
          ? `<div class="tl">${rows}</div>`
          : stateBlock("search", "لا نتائج مطابقة", "غيّر الفلتر أو كلمة البحث")
        : stateBlock(
            "clipboard",
            "لا يوجد سجل طبي بعد",
            OWN != null
              ? "لا توجد زيارات أو وصفات أو فحوصات لهذا المريض عندك"
              : "ستظهر هنا الزيارات والوصفات والفحوصات فور تسجيلها",
          )
    }`;
  hydrateIcons($("tBody"));

  $("tSeg").onclick = (e) => {
    const b = e.target.closest("[data-k]");
    if (b) {
      state.k = b.dataset.k;
      render();
    }
  };
  $("tQ").oninput = (e) => {
    state.q = e.target.value;
    const pos = e.target.selectionStart;
    render();
    $("tQ").focus();
    $("tQ").setSelectionRange(pos, pos);
  };
  $("tOrder").onclick = () => {
    state.order = state.order === "desc" ? "asc" : "desc";
    render();
  };
  $("tFold").onclick = () => {
    const keys = list.map((e) => e.k + e.id);
    const allOff = keys.every((k) => collapsed.has(k));
    keys.forEach((k) => (allOff ? collapsed.delete(k) : collapsed.add(k)));
    render();
  };
  $("tPrint").onclick = () => window.print();
}

/* ---------- تفاعلات الخط (طي + قفز إلى الزيارة) ---------- */
function toggle(key) {
  collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key);
  const el = document.getElementById("ev-" + key);
  if (!el) return;
  const off = collapsed.has(key);
  el.classList.toggle("collapsed", off);
  el.querySelector("[data-toggle]").setAttribute("aria-expanded", String(!off));
}
function goTo(key) {
  if (!document.getElementById("ev-" + key)) {
    state.k = "all";
    state.q = "";
    render();
  }
  const el = document.getElementById("ev-" + key);
  if (!el) return;
  collapsed.delete(key);
  el.classList.remove("collapsed");
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("tl-flash");
  setTimeout(() => el.classList.remove("tl-flash"), 1600);
}
$("tBody").addEventListener("click", (e) => {
  const g = e.target.closest("[data-goto]");
  if (g) {
    e.preventDefault();
    e.stopPropagation();
    return goTo(g.dataset.goto);
  }
  if (e.target.closest("a,button.btn")) return;
  const h = e.target.closest("[data-toggle]");
  if (h) toggle(h.dataset.toggle);
});
$("tBody").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const h = e.target.closest("[data-toggle]");
  if (h && e.target === h) {
    e.preventDefault();
    toggle(h.dataset.toggle);
  }
});
addEventListener("storage", () => {
  if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  render();
});

render();
