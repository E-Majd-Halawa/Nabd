/* Full-page "server unavailable" screen. No dependencies. Save as UTF-8.
   Usage: window.NabdServerDown.show() */
(function () {
  "use strict";

  var RETRY_SECONDS = 10;
  var TEXT = {
    ar: {
      dir: "rtl",
      title: "الخادم غير متاح",
      body: "تعذّر الاتصال بالنظام. لن يتم حفظ أي بيانات حتى يعود الاتصال.",
      wait: "إعادة المحاولة خلال {n} ثانية",
      checking: "جارٍ التحقق من الاتصال...",
      retry: "حاول مرة أخرى",
      other: "English"
    },
    en: {
      dir: "ltr",
      title: "Server unavailable",
      body: "We couldn't reach the system. No data will be saved until the connection is back.",
      wait: "Retrying in {n} seconds",
      checking: "Checking the connection...",
      retry: "Try again",
      other: "العربية"
    }
  };

  var shown = false;

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function detectLang() {
    var value = null;
    // A global declared with const/let is NOT a property of window.
    try { if (typeof LANG !== "undefined") value = LANG; } catch (e) {}
    value = value || read("clinic_lang") || document.documentElement.lang;
    return String(value || "ar").toLowerCase().indexOf("en") === 0 ? "en" : "ar";
  }

  function isDark() {
    var theme = read("clinic_theme");
    if (theme) return theme === "dark";
    return !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  }

  var CSS =
    "#nabd-down{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;" +
    "padding:24px;background:linear-gradient(135deg,#e8f4f8,#f7fafc);font-family:inherit;box-sizing:border-box}" +
    "#nabd-down.dark{background:linear-gradient(135deg,#07111f,#0d2a3f)}" +
    "#nabd-down .card{position:relative;width:100%;max-width:420px;padding:40px 28px 28px;border-radius:24px;" +
    "background:#fff;color:#12263a;text-align:center;box-shadow:0 24px 60px rgba(8,40,70,.18);animation:nd-in .4s ease}" +
    "#nabd-down.dark .card{background:#142033;color:#eaf2fb}" +
    "#nabd-down .icon{width:84px;height:84px;margin:0 auto 20px;border-radius:24px;display:flex;align-items:center;" +
    "justify-content:center;background:linear-gradient(135deg,#1d6fb8,#12a8a0);animation:nd-pulse 2s infinite}" +
    "#nabd-down h1{margin:0 0 10px;font-size:24px;line-height:1.4}" +
    "#nabd-down p{margin:0;font-size:15px;line-height:1.8;opacity:.75}" +
    "#nabd-down .status{margin:20px 0 10px;font-size:13px}" +
    "#nabd-down .bar{height:6px;border-radius:6px;background:rgba(127,150,170,.25);overflow:hidden}" +
    "#nabd-down .fill{height:100%;width:100%;background:linear-gradient(90deg,#1d6fb8,#12a8a0);transition:width 1s linear}" +
    "#nabd-down button{font:inherit;cursor:pointer;border:0}" +
    "#nabd-down .retry{width:100%;margin-top:22px;padding:14px;border-radius:14px;color:#fff;font-size:16px;font-weight:700;" +
    "background:linear-gradient(135deg,#1d6fb8,#12a8a0);transition:transform .15s,filter .15s}" +
    "#nabd-down .retry:hover{transform:translateY(-2px);filter:brightness(1.08)}" +
    "#nabd-down .retry:disabled{opacity:.6;cursor:wait;transform:none}" +
    "#nabd-down .lang{position:absolute;top:14px;inset-inline-end:14px;padding:6px 12px;border-radius:10px;" +
    "background:rgba(127,150,170,.18);color:inherit;font-size:13px}" +
    "@keyframes nd-in{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}" +
    "@keyframes nd-pulse{0%,100%{box-shadow:0 0 0 0 rgba(18,168,160,.45)}50%{box-shadow:0 0 0 14px rgba(18,168,160,0)}}" +
    "@media (prefers-reduced-motion:reduce){#nabd-down *{animation:none!important;transition:none!important}}";

  var ICON =
    '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/>' +
    '<path d="M7 7.5h.01M7 16.5h.01M14 14.5l4 4M18 14.5l-4 4"/></svg>';

  function render() {
    var lang = detectLang();
    var left = RETRY_SECONDS;
    var busy = false;

    var style = document.createElement("style");
    style.textContent = CSS;

    var root = document.createElement("div");
    root.id = "nabd-down";
    root.className = isDark() ? "dark" : "";
    root.setAttribute("role", "alertdialog");
    root.setAttribute("aria-modal", "true");
    root.innerHTML =
      '<div class="card"><button type="button" class="lang"></button>' +
      '<div class="icon">' + ICON + "</div><h1></h1><p></p>" +
      '<div class="status" aria-live="polite"></div><div class="bar"><div class="fill"></div></div>' +
      '<button type="button" class="retry"></button></div>';

    function q(selector) { return root.querySelector(selector); }

    function paint() {
      var t = TEXT[lang];
      root.lang = lang;
      root.dir = t.dir;
      q("h1").textContent = t.title;
      q("p").textContent = t.body;
      q(".retry").textContent = t.retry;
      q(".lang").textContent = t.other;
      q(".status").textContent = busy ? t.checking : t.wait.replace("{n}", left);
      q(".fill").style.width = (left / RETRY_SECONDS) * 100 + "%";
    }

    function failed() {
      busy = false;
      left = RETRY_SECONDS;
      q(".retry").disabled = false;
      paint();
    }

    function check() {
      if (busy) return;
      busy = true;
      q(".retry").disabled = true;
      paint();
      var x = new XMLHttpRequest();
      x.open("GET", "/api/health", true);
      x.timeout = 5000;
      x.onload = function () {
        try {
          if (x.status >= 200 && x.status < 300 && JSON.parse(x.responseText).ok === true) {
            location.reload();
            return;
          }
        } catch (e) {}
        failed();
      };
      x.onerror = x.ontimeout = failed;
      x.send();
    }

    q(".retry").onclick = check;
    q(".lang").onclick = function () {
      lang = lang === "ar" ? "en" : "ar";
      paint();
    };

    document.head.appendChild(style);
    document.body.appendChild(root);
    paint();
    q(".retry").focus();

    setInterval(function () {
      if (busy) return;
      left -= 1;
      if (left <= 0) check();
      else paint();
    }, 1000);
  }

  window.NabdServerDown = {
    show: function () {
      window._nabdServerDown = true;
      if (shown) return;
      shown = true;
      if (document.body) render();
      else document.addEventListener("DOMContentLoaded", render);
    }
  };
})();
