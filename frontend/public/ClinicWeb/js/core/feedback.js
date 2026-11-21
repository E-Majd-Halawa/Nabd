"use strict";
/* app/feedback.js – الإشعارات المنبثقة + قوالب الطباعة + البحث العربي (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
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
  return `<header class="sh-head"><div class="sh-brand"><span class="sh-logo">${brandLogo(22)}</span><div><h2>${esc(brandTitle(title))}</h2><div class="sh-sub">${esc(sub)}</div></div></div>
    <div class="sh-no"><strong>${esc(no)}</strong><span>${esc(dateTxt || "")}</span></div></header>`;
}
// تذييل موحّد: من طبع ومتى + سطر توقيع اختياري
function sheetFoot(opts) {
  opts = opts || {};
  const u = me();
  return `${opts.sign ? `<div class="sign-row">${opts.sign}</div>` : ""}${opts.note ? `<p class="sh-note">${esc(opts.note)}</p>` : ""}
    <footer class="sh-foot"><span>${esc(brandName("نظام العيادات الطبية"))}</span><span>طُبع بواسطة ${esc(u ? u.fullName : "")} · ${esc(new Date().toLocaleString("ar-EG-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }))}</span></footer>`;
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
