"use strict";
/* حسابي: تغيير كلمة مرور المستخدم المسجّل (كل الأدوار).
   يعمل فقط في وضع الخادم: POST /api/auth/change-password يتحقق من
   كلمة المرور الحالية في الباك إند، وبعد النجاح تُلغى كل الجلسات
   فيسجّل المستخدم دخوله من جديد بكلمة المرور الجديدة. */
buildLayout("account.html", "حسابي");

const serverMode = typeof NabdAPI !== "undefined" && NabdAPI.isServer();
const meUser = me() || {};

$("content").innerHTML = `
  <section class="card set-card">
    <h3>${icon("user")} حسابي</h3>
    <p class="muted">${escapeHtml(meUser.fullName || "")}${meUser.username ? ` <span dir="ltr">(${escapeHtml(meUser.username)})</span>` : ""}</p>
    ${serverMode ? "" : `<div class="alert-box warn">${icon("alert")}<div>تغيير كلمة المرور متاح عند الاتصال بالخادم فقط.</div></div>`}
    <form id="pwForm" autocomplete="off" style="margin-top:12px">
      <div class="form-group">
        <label for="pwCurrent">كلمة المرور الحالية</label>
        <input class="form-control" id="pwCurrent" type="password" autocomplete="current-password" maxlength="128" ${serverMode ? "" : "disabled"}>
      </div>
      <div class="form-group">
        <label for="pwNew">كلمة المرور الجديدة (8 أحرف على الأقل)</label>
        <input class="form-control" id="pwNew" type="password" autocomplete="new-password" maxlength="128" ${serverMode ? "" : "disabled"}>
      </div>
      <div class="form-group">
        <label for="pwConfirm">تأكيد كلمة المرور الجديدة</label>
        <input class="form-control" id="pwConfirm" type="password" autocomplete="new-password" maxlength="128" ${serverMode ? "" : "disabled"}>
      </div>
      <div class="msg err" id="pwMsg" role="alert"></div>
      <div class="actions">
        <button class="btn btn-success" type="submit" id="pwSubmit" ${serverMode ? "" : "disabled"}>${icon("lock")} تغيير كلمة المرور</button>
      </div>
      <small class="muted">بعد التغيير ستُلغى كل جلساتك الحالية وستسجّل دخولك من جديد بكلمة المرور الجديدة.</small>
    </form>
  </section>`;
hydrateIcons();

$("pwForm").onsubmit = (e) => {
  e.preventDefault();
  const msg = $("pwMsg");
  msg.textContent = "";
  const current = $("pwCurrent").value;
  const next = $("pwNew").value;
  const confirm = $("pwConfirm").value;
  if (!current) return (msg.textContent = "أدخل كلمة المرور الحالية");
  if (next.length < 8) return (msg.textContent = "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل");
  if (next === current) return (msg.textContent = "كلمة المرور الجديدة مطابقة للحالية");
  if (next !== confirm) return (msg.textContent = "تأكيد كلمة المرور غير مطابق");
  const btn = $("pwSubmit");
  btn.disabled = true;
  const r = NabdAPI.request("POST", "/api/auth/change-password", {
    currentPassword: current,
    newPassword: next,
  });
  if (r.status === 200) {
    $("pwCurrent").value = $("pwNew").value = $("pwConfirm").value = "";
    toast("تم تغيير كلمة المرور — سجّل دخولك من جديد", "ok");
    setTimeout(() => logout(), 1200);
    return;
  }
  btn.disabled = false;
  const code = r.data && r.data.code;
  msg.textContent =
    code === "current_password_incorrect"
      ? "كلمة المرور الحالية غير صحيحة"
      : code === "password_too_short"
        ? "كلمة المرور الجديدة قصيرة (8 أحرف على الأقل)"
        : code === "password_unchanged"
          ? "كلمة المرور الجديدة مطابقة للحالية"
          : r.status === 429
            ? "محاولات كثيرة — انتظر دقيقة ثم حاول من جديد"
            : "تعذّر تغيير كلمة المرور، حاول من جديد";
};
