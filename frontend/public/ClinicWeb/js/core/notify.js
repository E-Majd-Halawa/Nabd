"use strict";
/* app/notify.js – الإشعارات الداخلية + الجرس (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- الإشعارات الداخلية (لكل دور أو لمستخدم بعينه) ---------- */
const doctorUserIds = (did) =>
  DB.get("users")
    .filter((u) => u.role === "doctor" && String(u.doctorId) === String(did))
    .map((u) => u.id);
// o: { to:'doctor'|'pharmacist'|..., user:رقم مستخدم (اختياري)، type, text, link }
function notify(o) {
  if (typeof NabdAPI !== "undefined" && NabdAPI.isServer() && NabdAPI.session()) {
    DB.insert("notifs", { to: o.to || "", user: o.user || null, type: o.type || "info", text: o.text, link: o.link || "" });
    return;
  }
  const all = DB.get("notifs");
  const id = (all.length ? Math.max(...all.map((x) => Number(x.id))) : 0) + 1;
  all.push({
    id,
    date: new Date().toISOString(),
    readBy: [],
    to: o.to || "",
    user: o.user || null,
    type: o.type || "info",
    text: o.text,
    link: o.link || "",
  });
  DB.set("notifs", all.slice(-200));
}
function notifyDoctor(doctorId, o) {
  doctorUserIds(doctorId).forEach((uid) =>
    notify(Object.assign({}, o, { user: uid, to: "" })),
  );
}
function myNotifs() {
  const u = me();
  if (!u) return [];
  return DB.get("notifs")
    .filter((n) => (n.user ? String(n.user) === String(u.id) : n.to === u.role))
    .reverse();
}
const isUnread = (n) => !(n.readBy || []).includes(me().id);
function markNotifRead(ids) {
  if (typeof NabdAPI !== "undefined" && NabdAPI.isServer() && NabdAPI.session()) {
    ids.forEach((id) => NabdAPI.request("PATCH", "/api/notifications/" + id + "/read", {}));
    NabdAPI.hydrateTable("notifs");
    return;
  }
  const u = me(),
    set = new Set(ids.map(String));
  DB.set(
    "notifs",
    DB.get("notifs").map((n) =>
      set.has(String(n.id)) && !(n.readBy || []).includes(u.id)
        ? Object.assign({}, n, { readBy: (n.readBy || []).concat(u.id) })
        : n,
    ),
  );
}
const NOTIF_ICON = {
  rx: "pill",
  lab: "flask",
  result: "flask",
  stock: "package",
  invoice: "receipt",
  pay: "banknote",
  arrive: "user",
  info: "info",
};
function timeAgo(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "الآن";
  if (m < 60) return "منذ " + m + " د";
  const h = Math.round(m / 60);
  if (h < 24) return "منذ " + h + " س";
  return new Date(iso).toLocaleDateString("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "short",
  });
}
/* ---------- نافذة «تحصيل مبلغ إضافي» (للاستقبال) ----------
   تظهر في أي صفحة عندما توجد فاتورة مفتوحة عليها payAsk (طلبها الطبيب: فحوصات...) وما زال عليها متبقٍّ.
   «لاحقاً» تخفيها في هذه الجلسة فقط (يبقى الإشعار في الجرس). تختفي نهائياً عند السداد.
   في وضع الخادم الفواتير والإشعارات من قاعدة البيانات؛ في الوضع المحلي من متصفح هذا الجهاز. */
const _paSeenKey = "pay_ask_seen";
function payAskPending() {
  if (typeof me !== "function" || !me() || !can("cash.write") || typeof invRemaining !== "function") return [];
  let seen = {};
  try { seen = JSON.parse(sessionStorage.getItem(_paSeenKey) || "{}"); } catch (e) {}
  return DB.get("invoices").filter(
    (i) => i.payAsk && i.situation === "مفتوحة" && invRemaining(i) > 0 && !seen[i.id + ":" + i.payAsk.at],
  );
}
function closePayAsk(later) {
  const m = $("mPayAsk");
  if (!m) return;
  if (later && m.dataset.key) {
    let seen = {};
    try { seen = JSON.parse(sessionStorage.getItem(_paSeenKey) || "{}"); } catch (e) {}
    seen[m.dataset.key] = 1;
    try { sessionStorage.setItem(_paSeenKey, JSON.stringify(seen)); } catch (e) {}
  }
  m.remove();
}
function checkPayAsk() {
  if ($("mPayAsk")) return;
  if (document.querySelector(".modal.open")) return; // لا نقاطع نافذة مفتوحة (دفعة، تسوية...)
  const list = payAskPending();
  if (!list.length) return;
  const i = list[0], pa = i.payAsk, rem = invRemaining(i);
  const m = document.createElement("div");
  m.className = "modal open";
  m.id = "mPayAsk";
  m.dataset.key = i.id + ":" + pa.at;
  m.setAttribute("role", "dialog");
  m.setAttribute("aria-modal", "true");
  m.setAttribute("aria-labelledby", "mPayAskT");
  m.innerHTML = `<div class="modal-box" style="max-width:460px">
    <div class="modal-head"><h3 id="mPayAskT">${icon("banknote", 18)} تحصيل مبلغ إضافي${list.length > 1 ? ` <small>(+${list.length - 1} أخرى)</small>` : ""}</h3></div>
    <p>${esc(pa.what)} للمريض <b>${esc(nameOf("patients", i.patient))}</b>.</p>
    <div class="kv-grid"><div><span>المطلوب تحصيله</span><b>${money(pa.amount)}</b></div><div><span>المتبقي على الفاتورة #${i.id}</span><b>${money(rem)}</b></div></div>
    <div class="modal-foot"><button class="btn btn-success" type="button" data-pa="go">${icon("banknote")} تحصيل الآن</button><button class="btn btn-gray" type="button" data-pa="later">لاحقاً</button></div>
  </div>`;
  m.onclick = (e) => {
    const b = e.target.closest("[data-pa]");
    if (b && b.dataset.pa === "go") {
      markNotifRead(myNotifs().filter((n) => n.type === "pay" && /[?&]pay=(\d+)/.test(n.link || "") && String(RegExp.$1) === String(i.id)).map((n) => n.id));
      closePayAsk(false);
      location.href = "cashier.html?pay=" + encodeURIComponent(i.id);
    } else if ((b && b.dataset.pa === "later") || e.target === m) closePayAsk(true);
  };
  m.addEventListener("keydown", (e) => { if (e.key === "Escape") closePayAsk(true); });
  document.body.appendChild(m);
  hydrateIcons(m);
  const go = m.querySelector('[data-pa="go"]');
  if (go) go.focus();
}

let _lastNotifId = null;
function initBell() {
  const btn = $("bellBtn"),
    panel = $("notifPanel");
  if (!btn) return;
  const paint = () => {
    const list = myNotifs(),
      un = list.filter(isUnread);
    const n = $("bellN");
    n.hidden = !un.length;
    n.textContent = un.length > 9 ? "9+" : un.length;
    btn.classList.toggle("has-new", un.length > 0);
    if (!panel.hidden) {
      panel.innerHTML =
        `<div class="np-head"><strong>الإشعارات</strong>${un.length ? '<button type="button" class="np-all">تعليم الكل كمقروء</button>' : ""}</div>` +
        (list.length
          ? `<div class="np-list">${list
              .slice(0, 20)
              .map(
                (x) =>
                  `<button type="button" class="np-item${isUnread(x) ? " un" : ""}" data-id="${x.id}" data-link="${esc(x.link)}"><span class="np-ic">${icon(NOTIF_ICON[x.type] || "info")}</span><span class="np-tx">${esc(x.text)}<small>${timeAgo(x.date)}</small></span></button>`,
              )
              .join("")}</div>`
          : '<div class="np-empty">لا توجد إشعارات</div>');
    }
    return list;
  };
  const tick = (first) => {
    const list = paint(),
      top = list.length ? Number(list[0].id) : 0;
    if (
      !first &&
      _lastNotifId != null &&
      top > _lastNotifId &&
      isUnread(list[0])
    )
      toast(list[0].text, "info", { ms: 4000 });
    _lastNotifId = top;
    checkPayAsk();
  };
  btn.onclick = (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    paint();
  };
  panel.onclick = (e) => {
    e.stopPropagation();
    if (e.target.closest(".np-all")) {
      markNotifRead(myNotifs().map((x) => x.id));
      return paint();
    }
    const it = e.target.closest(".np-item");
    if (!it) return;
    markNotifRead([it.dataset.id]);
    paint();
    const link = it.dataset.link;
    if (link && link !== location.pathname.split("/").pop() + location.search)
      location.href = link;
  };
  document.addEventListener("click", () => {
    panel.hidden = true;
  });
  addEventListener("storage", () => tick(false));
  setInterval(() => tick(false), 4000);
  tick(true);
}
