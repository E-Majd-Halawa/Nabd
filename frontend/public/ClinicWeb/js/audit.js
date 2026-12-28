"use strict";
/* سجل التدقيق (للمدير): يعرض GET /api/audit من الباك إند.
   الصلاحية الفعلية في الباك إند (@Perm('audit') — للمدير فقط)،
   وهذه الصفحة محجوبة في الواجهة بصلاحية 'audit' أيضاً.
   كل القيم القادمة من الخادم تُهرَّب بـ escapeHtml قبل العرض. */
buildLayout("audit.html", "سجل التدقيق");

const serverMode = typeof NabdAPI !== "undefined" && NabdAPI.isServer();

$("content").innerHTML = `
  <section class="card">
    <h3>${icon("shield")} سجل التدقيق</h3>
    ${serverMode ? "" : `<div class="alert-box warn">${icon("alert")}<div>سجل التدقيق متاح عند الاتصال بالخادم فقط.</div></div>`}
    <form id="auFilters" autocomplete="off" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin:12px 0">
      <div class="form-group" style="margin:0">
        <label for="auAction">الإجراء</label>
        <input class="form-control" id="auAction" dir="ltr" placeholder="e.g. lab.amend" ${serverMode ? "" : "disabled"}>
      </div>
      <div class="form-group" style="margin:0">
        <label for="auEntity">الكيان</label>
        <input class="form-control" id="auEntity" dir="ltr" placeholder="e.g. lab_request" ${serverMode ? "" : "disabled"}>
      </div>
      <div class="form-group" style="margin:0">
        <label for="auUser">رقم المستخدم</label>
        <input class="form-control" id="auUser" type="number" min="1" style="width:130px" ${serverMode ? "" : "disabled"}>
      </div>
      <div class="form-group" style="margin:0">
        <label for="auLimit">العدد</label>
        <select class="form-control" id="auLimit" ${serverMode ? "" : "disabled"}>
          <option value="50" selected>50</option>
          <option value="100">100</option>
          <option value="200">200</option>
        </select>
      </div>
      <button class="btn btn-primary" type="submit" ${serverMode ? "" : "disabled"}>${icon("search")} عرض</button>
    </form>
    <div class="msg err" id="auMsg" role="alert"></div>
    <div class="table-wrap"><table class="grid">
      <thead><tr><th>#</th><th>الوقت</th><th>الإجراء</th><th>التفاصيل</th></tr></thead>
      <tbody id="auRows"></tbody>
    </table></div>
  </section>`;
hydrateIcons();

function renderAudit() {
  if (!serverMode) return;
  const q = new URLSearchParams();
  const action = $("auAction").value.trim();
  const entity = $("auEntity").value.trim();
  const userId = $("auUser").value.trim();
  if (action) q.set("action", action);
  if (entity) q.set("entity", entity);
  if (userId) q.set("userId", userId);
  q.set("limit", $("auLimit").value);
  const r = NabdAPI.request("GET", "/api/audit?" + q.toString());
  const msg = $("auMsg");
  if (r.status !== 200) {
    msg.textContent =
      r.status === 403
        ? "ليست لديك صلاحية عرض سجل التدقيق"
        : "تعذّر تحميل سجل التدقيق، حاول من جديد";
    $("auRows").innerHTML = "";
    return;
  }
  msg.textContent = "";
  const items = (r.data && r.data.items) || [];
  $("auRows").innerHTML = items.length
    ? items
        .map((row) => {
          let meta = "";
          try {
            meta = JSON.stringify(row.meta || {}, null, 1);
          } catch (e) {
            meta = String(row.meta || "");
          }
          const when = row.created_at
            ? new Date(row.created_at).toLocaleString("ar-EG-u-nu-latn")
            : "";
          return `<tr><td>${escapeHtml(row.id)}</td><td>${escapeHtml(when)}</td><td dir="ltr" style="text-align:start">${escapeHtml(row.action)}</td><td><pre dir="ltr" style="text-align:start;margin:0;white-space:pre-wrap;font-size:12px">${escapeHtml(meta)}</pre></td></tr>`;
        })
        .join("")
    : emptyRow(4, "shield", "لا توجد سجلات مطابقة", "", "", "");
}

$("auFilters").onsubmit = (e) => {
  e.preventDefault();
  renderAudit();
};
renderAudit();
