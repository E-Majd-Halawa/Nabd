/* =========================================================
   نبض — نظام الأيقونات
   أيقونات SVG خطية موحّدة تحلّ محل الإيموجي في كل الموقع.
   تعمل تلقائيًا على المحتوى الثابت والمحتوى الذي يولّده script.js
   (بما فيه تبديل اللغة والوضع الليلي) دون تعديل أي نص.
   ========================================================= */
(function () {
  "use strict";

  /* مسارات الأيقونات (شبكة 24×24، خط 1.8) */
  const P = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    steth: '<path d="M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
    heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>',
    pulse: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/><path d="M3.2 12h6.3l.5-1 2 4.5 2-7 1.5 3.5h5.3"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    hospital: '<path d="M12 6v4M14 8h-4M14 14h-4M14 18h-4"/><path d="M18 12h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2"/><path d="M18 22V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v18"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    syringe: '<path d="m18 2 4 4M17 7l3-3M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5M9 11l4 4M5 19l-3 3M14 4l6 6"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    check: '<path d="M22 11.1V12a10 10 0 1 1-5.9-9.1"/><path d="M22 4 12 14l-3-3"/>',
    insta: '<rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.4A4 4 0 1 1 12.6 8 4 4 0 0 1 16 11.4z"/><path d="M17.5 6.5h.01"/>',
    fb: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a2 2 0 0 1-2.06 0L2 7"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    sparkles: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>',
    bot: '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4M8 16h.01M16 16h.01"/>',
    bone: '<path d="M17 10c.7-.7 1.7 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .8.7 1.8 0 2.5l-7 7c-.7.7-1.7 0-2.5 0a2.5 2.5 0 0 0 0 5c.3 0 .5.2.5.5a2.5 2.5 0 1 0 5 0c0-.8-.7-1.8 0-2.5z"/>',
    tooth: '<path d="M7 3C4.5 3 3 5 3 7.5c0 2 1 3.500 1.500 5.500.5 2 .7 4 1.500 7 .4 1.400 2 1.400 2.400 0 .5-2 1-4.500 3.600-4.500s3.100 2.500 3.600 4.500c.4 1.400 2 1.400 2.400 0 .8-3 1-5 1.500-7C20 11 21 9.500 21 7.500 21 5 19.500 3 17 3c-2 0-3 1-5 1S9 3 7 3z"/>',
    baby: '<path d="M9 12h.01M15 12h.01M10 16c.5.3 1.200.5 2 .5s1.500-.2 2-.5"/><path d="M19 6.300a9 9 0 0 1 1.800 3.900 2 2 0 0 1 0 3.600 9 9 0 0 1-17.600 0 2 2 0 0 1 0-3.600A9 9 0 0 1 12 3c2 0 3.500 1.100 3.500 2.500s-.9 2.500-2 2.500c-.8 0-1.500-.4-1.500-1"/>',
    brain: '<path d="M12 5a3 3 0 1 0-6 .1 4 4 0 0 0-2.500 5.700 4 4 0 0 0 .6 6.600A4 4 0 1 0 12 18z"/><path d="M12 5a3 3 0 1 1 6 .1 4 4 0 0 1 2.500 5.700 4 4 0 0 1-.6 6.600A4 4 0 1 1 12 18z"/><path d="M12 5v13"/>',
    venus: '<circle cx="12" cy="9" r="5"/><path d="M12 14v8M9 19h6"/>',
    drop: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.900-3-5.500S12.500 5 12 2.500C11.500 5 10 7.400 8 9c-2 1.600-3 3.500-3 6a7 7 0 0 0 7 7z"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>',
    pill: '<path d="m10.500 20.500-7-7a4.950 4.950 0 0 1 7-7l7 7a4.950 4.950 0 0 1-7 7z"/><path d="m8.500 8.500 7 7"/>',
    flask: '<path d="M10 2v7.500L4.500 19a2 2 0 0 0 1.700 3h11.600a2 2 0 0 0 1.700-3L14 9.500V2"/><path d="M8.500 2h7M7 16h10"/>',
    sofa: '<path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 11v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v2H6v-2a2 2 0 0 0-4 0z"/><path d="M4 18v2M20 18v2"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    bed: '<path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.300-4.300"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.500 12.900 17 22l-5-3-5 3 1.500-9.100"/>',
    shield: '<path d="M20 13c0 5-3.500 7.500-7.700 9a1 1 0 0 1-.7 0C7.500 20.500 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.500-1.200 6.200-2.700a1.200 1.200 0 0 1 1.500 0C14.500 3.800 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    phoneS: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
    trophy: '<path d="M6 9H4.500a2.500 2.500 0 0 1 0-5H6M18 9h1.500a2.500 2.500 0 0 0 0-5H18M4 22h16M10 14.700V17c0 .5-.5 1-1 1.200-1.200.6-2 2-2 3.800M14 14.700V17c0 .5.5 1 1 1.200 1.200.6 2 2 2 3.800M18 2H6v7a6 6 0 0 0 12 0z"/>',
    star: '<path d="m12 2 3.100 6.300 6.900 1-5 4.900 1.200 6.900L12 17.800 5.800 21.100 7 14.200 2 9.300l6.900-1z"/>',
    therm: '<path d="M14 4v10.500a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z"/>',
    lungs: '<path d="M12 3v8"/><path d="M10 7C7 8 4.500 13 4.500 17.500A2.500 2.500 0 0 0 8.500 19.500L12 17V10"/><path d="M14 7c3 1 5.500 6 5.500 10.500a2.500 2.500 0 0 1-4 2L12 17"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    pen: '<path d="M12 20h9"/><path d="M16.500 3.500a2.100 2.100 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  };

  /* خريطة الإيموجي ← اسم الأيقونة (null = حذف الإيموجي) */
  const MAP = {
    "☰": "menu", "✕": "x", "🌙": "moon", "☀": "sun", "⏱": "clock", "🕘": "clock",
    "🩺": "steth", "👨‍⚕": "steth", "👩‍⚕": "steth", "💚": "heart", "❤": "pulse",
    "💓": "pulse", "🫀": "pulse", "💳": "card", "💵": "cash", "🏥": "hospital",
    "🔒": "lock", "🔐": "lock", "💉": "syringe", "🚨": "alert", "📍": "pin",
    "📞": "phone", "🔔": "bell", "🔗": "link", "✅": "check", "📷": "insta",
    "📘": "fb", "💬": "chat", "✉": "mail", "⚙": "sliders", "✨": "sparkles",
    "🎉": "sparkles", "🤖": "bot", "🦴": "bone", "🦷": "tooth", "👶": "baby",
    "🧠": "brain", "🤰": "venus", "🧴": "drop", "🩻": "scan", "💊": "pill",
    "🧪": "flask", "🛋": "sofa", "🖥": "monitor", "🛏": "bed", "👤": "user",
    "👩": "user", "👨": "user", "🔍": "search", "🏅": "award", "⚕": "shield",
    "📱": "phoneS", "🏆": "trophy", "⭐": "star", "🌡": "therm", "🫁": "lungs",
    "🧲": "activity", "✍": "pen", "📅": "cal", "📝": "doc", "↑": "arrowUp",
    "👋": null,
  };

  const svg = (name, cls) =>
    '<svg class="ni' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    P[name] + "</svg>";

  /* تعبير نمطي واحد يلتقط كل الإيموجي المعروفة (الأطول أولًا) */
  const keys = Object.keys(MAP).sort((a, b) => b.length - a.length);
  const RE = new RegExp(
    keys.map((k) => Array.from(k).map((c) => c + "\\uFE0F?").join("")).join("|"),
    "gu",
  );
  const norm = (s) => s.replace(/\uFE0F/g, "");

  /* نص → HTML (للاستخدام داخل القوالب) */
  function ni(str) {
    return String(str).replace(RE, (m) => {
      const n = MAP[norm(m)];
      return n ? svg(n) : "";
    });
  }
  ni.svg = svg;

  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "OPTION", "SELECT", "TITLE", "SVG", "INPUT"]);

  function paintText(node) {
    const txt = node.nodeValue;
    RE.lastIndex = 0;
    if (!RE.test(txt)) return;
    RE.lastIndex = 0;
    const html = ni(txt.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    node.replaceWith(tpl.content);
  }

  function paint(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      if (root.parentNode && !SKIP.has(root.parentNode.nodeName.toUpperCase())) paintText(root);
      return;
    }
    if (root.nodeType !== 1 || SKIP.has(root.nodeName.toUpperCase())) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        SKIP.has(n.parentNode.nodeName.toUpperCase()) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const list = [];
    while (w.nextNode()) list.push(w.currentNode);
    list.forEach(paintText);
  }
  ni.paint = paint;

  /* مراقبة أي محتوى جديد أو متغيّر (تبديل اللغة، الشات، المودالات…) */
  let queued = new Set(), scheduled = false;
  const flush = () => {
    scheduled = false;
    const items = [...queued];
    queued = new Set();
    items.forEach((n) => n.isConnected && paint(n));
  };
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") queued.add(m.target);
      else m.addedNodes.forEach((n) => queued.add(n));
    }
    if (!scheduled) { scheduled = true; queueMicrotask(flush); }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  window.ni = ni;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => paint(document.body));
  else paint(document.body);
})();
