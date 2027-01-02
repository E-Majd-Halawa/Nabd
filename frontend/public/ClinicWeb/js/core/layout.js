"use strict";
/* app/layout.js – التخطيط + النوافذ + صفحات الحالة (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- التخطيط (الشريط العلوي + القائمة الجانبية) ---------- */
const MENU = [
  { href: "dashboard.html", icon: "home", text: "الرئيسية" },
  { href: "myday.html", icon: "clipboard", text: "يومي" },
  { href: "tasks.html", icon: "list", text: "مهامي وملاحظاتي" },
  { href: "templates.html", icon: "file-text", text: "قوالب الكشف" },
  { href: "patients.html", icon: "users", text: "المرضى" },
  { href: "appointments.html", icon: "calendar", text: "المواعيد" },
  { href: "online.html", icon: "globe", text: "الحجوزات الأونلاين", badge: () => DB.get("patients").filter(regIncomplete).length },
  { href: "queue.html", icon: "clock", text: "شاشة الطابور" },
  { href: "invoice.html", icon: "receipt", text: "الفواتير" },
  { href: "cashier.html", icon: "banknote", text: "الصندوق" },
  { href: "daily.html", icon: "clipboard", text: "ملخص اليوم" },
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
  { href: "audit.html", icon: "shield", text: "سجل التدقيق" },
  { href: "settings.html", icon: "wrench", text: "الإعدادات" },
  { href: "account.html", icon: "lock", text: "حسابي" },
  { href: "reviews.html", icon: "star", text: "الآراء والتقييمات" },
  { href: "home-admin.html", icon: "globe", text: "إدارة الصفحة الرئيسية" },
];

function buildLayout(active, title) {
  const user = me();
  if (!user) halt("login.html");
  const need = PAGE_PERM[active];
  if (need && !can(need))
    halt("denied.html?from=" + encodeURIComponent(active));
  const main = $("content");
  // آخر اليوم: المواعيد المحجوزة التي مضى يومها تتحوّل إلى «لم يحضر» (وتُعاد المحاولة كل 10 دقائق لمن يترك الصفحة مفتوحة)
  try { sweepNoShows(); } catch (e) {}
  if (!window._nsTimer)
    window._nsTimer = setInterval(() => {
      try { if (sweepNoShows() && typeof render === "function") render(); } catch (e) {}
    }, 600000);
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
        : `<a href="${m.href}" class="${m.href === active ? "active" : ""}"><span>${icon(m.icon)}</span><span>${m.text}</span>${m.badge && m.badge() ? `<em class="soon nav-n">${m.badge()}</em>` : ""}</a>`,
    )
    .join("");
  const homeAdminBtn = can(PAGE_PERM["home-admin.html"])
    ? `<a class="icon-btn home-admin-btn" href="home-admin.html" aria-label="إدارة الصفحة الرئيسية" title="إدارة الصفحة الرئيسية"${active === "home-admin.html" ? ' aria-current="page"' : ""}>${icon("globe")}<span>إدارة الصفحة الرئيسية</span></a>`
    : "";
  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <header class="topbar">
      <div class="brand"><button id="menuToggle" aria-label="القائمة">${icon("menu", 22)}</button><span class="logo">${brandLogo(22)}</span> <span class="brand-name">${esc(brandName("نظام العيادات الطبية الإلكترونية"))}</span></div>
      <div class="user">${homeAdminBtn}<span class="bell-wrap"><button class="icon-btn" id="bellBtn" aria-label="الإشعارات"><span class="ico">${icon("bell")}</span><b class="bell-n" id="bellN" hidden></b></button><div class="notif-panel" id="notifPanel" hidden></div></span><button class="icon-btn lang-btn" id="langBtn" aria-label="Language / اللغة">${icon("globe")}<span>${LANG === "en" ? "عربي" : "EN"}</span></button><button class="icon-btn" id="themeBtn" aria-label="تبديل الثيم"><span class="ico"></span></button><span class="uname">${icon("user")} ${esc(user.fullName)} <span class="role-badge r-${user.role}">${ROLES[user.role].label}</span></span><button class="link" id="logoutBtn">${icon("log-out")} خروج</button></div>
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
  const ft = brandFootHtml();
  if (ft) {
    const f = document.createElement("footer");
    f.className = "app-foot";
    f.innerHTML = ft;
    $("mainWrap").appendChild(f);
  }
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
  initIdleTimeout(active);
}

/* ---------- مهلة الخمول: تسجيل خروج تلقائي بعد 30 دقيقة بلا نشاط ----------
   تحمي جلسة مفتوحة على جهاز مشترك في العيادة. تُستثنى صفحات الطباعة
   والملصقات (تُفتح وتُترك)؛ شاشة الطابور لا تستعمل buildLayout أصلاً. */
const IDLE_MS = 30 * 60 * 1000;
const IDLE_EXEMPT = ["apptslip.html", "docprint.html", "rxprint.html", "labprint.html", "doselabel.html", "purchaseprint.html", "queue.html"];
function initIdleTimeout(active) {
  if (window._idleTimer || IDLE_EXEMPT.includes(active)) return;
  const arm = () => {
    clearTimeout(window._idleTimer);
    window._idleTimer = setTimeout(() => {
      if (typeof toast === "function") toast("سُجّل خروجك تلقائياً بسبب الخمول", "warn");
      setTimeout(() => logout(), 800);
    }, IDLE_MS);
  };
  ["pointerdown", "keydown", "touchstart"].forEach((ev) =>
    document.addEventListener(ev, arm, { passive: true }),
  );
  arm();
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

/* نافذة سؤال قصير (بديل prompt): تعيد Promise بالنص المكتوب، أو null عند الإلغاء (Esc / الخلفية / رجوع).
   askReason({ title, hint, label, okText, chips: ['سبب جاهز', ...], danger: true }) */
function askReason(o) {
  o = o || {};
  return new Promise((resolve) => {
    const old = $("mAsk");
    if (old) old.remove();
    const prev = document.activeElement;
    const m = document.createElement("div");
    m.className = "modal";
    m.id = "mAsk";
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    m.setAttribute("aria-labelledby", "mAskT");
    const chips = (o.chips || [])
      .map((c) => `<button type="button" class="ask-chip">${esc(c)}</button>`)
      .join("");
    m.innerHTML = `<div class="modal-box" style="max-width:480px">
      <div class="modal-head"><h3 id="mAskT">${esc(o.title || "")}</h3><button class="x" type="button" data-ask="cancel" aria-label="إغلاق">${icon("x")}</button></div>
      ${o.hint ? `<p class="muted ask-hint">${esc(o.hint)}</p>` : ""}
      <div class="form-group"><label for="mAskIn">${esc(o.label || "السبب")}</label><input class="form-control" id="mAskIn" maxlength="${o.max || 160}" autocomplete="off"></div>
      ${chips ? `<div class="ask-chips">${chips}</div>` : ""}
      <div class="msg" id="mAskMsg" role="alert"></div>
      <div class="modal-foot"><button class="btn ${o.danger === false ? "btn-success" : "btn-danger"}" type="button" data-ask="ok">${esc(o.okText || "تأكيد")}</button><button class="btn btn-gray" type="button" data-ask="cancel">رجوع</button></div>
    </div>`;
    let done = false;
    let obs = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      if (obs) obs.disconnect();
      m.classList.remove("open");
      setTimeout(() => m.remove(), 300);
      try { if (prev && prev.focus) prev.focus(); } catch (e) {}
      resolve(v);
    };
    document.body.appendChild(m);
    // Esc والضغط على الخلفية يغلقان النافذة بإزالة الصنف open: نعتبره إلغاءً
    obs = new MutationObserver(() => { if (!m.classList.contains("open")) finish(null); });
    obs.observe(m, { attributes: true, attributeFilter: ["class"] });
    const inp = m.querySelector("#mAskIn"), msg = m.querySelector("#mAskMsg");
    const submit = () => {
      const v = inp.value.trim();
      if (!v) {
        msg.className = "msg";
        void msg.offsetWidth;                       // لإعادة تشغيل حركة الاهتزاز
        msg.className = "msg err";
        msg.textContent = o.empty || "اكتب السبب";
        inp.focus();
        return;
      }
      finish(v);
    };
    m.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ask]");
      if (b) return b.dataset.ask === "ok" ? submit() : finish(null);
      const c = e.target.closest(".ask-chip");
      if (c) { inp.value = c.textContent; msg.textContent = ""; inp.focus(); }
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submit(); }
    });
    inp.addEventListener("input", () => { msg.textContent = ""; });
    requestAnimationFrame(() => { m.classList.add("open"); inp.focus(); });
  });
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
