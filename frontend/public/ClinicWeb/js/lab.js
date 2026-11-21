buildLayout("lab.html", "طلبات المختبر");
const CAN_RES = can("lab.results");
let filter = "open",
  q = "";
$("content").innerHTML = `
  <div class="stats" id="stats"></div>
  <div class="card table-wrap" style="padding:0">
    <div class="toolbar" style="padding:14px 14px 0">
      <div class="seg" id="seg"><button type="button" data-f="open" class="on">الطابور</button><button type="button" data-f="done">المكتملة</button><button type="button" data-f="all">الكل</button></div>
      <input class="form-control search" id="q" placeholder="بحث باسم المريض أو رقم الطلب...">
    </div>
    <table class="grid"><thead><tr><th>رقم</th><th>المريض</th><th>الطبيب</th><th>الفحوصات</th><th>الأولوية</th><th>الوقت</th><th>الحالة</th><th></th></tr></thead><tbody id="rows"></tbody></table>
  </div>
  <div class="modal" id="rModal"><div class="modal-box" style="max-width:860px">
    <div class="modal-head"><h3 id="rTitle"></h3><button class="x" type="button" id="rClose" aria-label="إغلاق">${icon("x", 18)}</button></div>
    <div id="rBody"></div><div class="msg err" id="rMsg"></div>
    <div class="modal-foot"><button class="btn btn-primary" id="rDraft" type="button">حفظ مؤقت</button><button class="btn btn-success" id="rOk" type="button">${icon("check")} اعتماد النتائج</button><button class="btn btn-danger" id="rCancel" type="button">إغلاق</button></div>
  </div></div>`;
hydrateIcons();
let cur = null;

function render() {
  const all = DB.get("labreqs").filter((r) => r.status !== LAB_ST.cancel),
    nq = norm(q),
    td = new Date().toDateString();
  $("stats").innerHTML = [
    ["جديد", all.filter((r) => r.status === LAB_ST.new).length, "clock"],
    ["قيد التنفيذ", all.filter((r) => r.status === LAB_ST.run).length, "flask"],
    [
      "مستعجل",
      all.filter((r) => r.priority === "مستعجل" && r.status !== LAB_ST.done)
        .length,
      "alert",
    ],
    [
      "اكتمل اليوم",
      all.filter((r) => r.doneAt && new Date(r.doneAt).toDateString() === td)
        .length,
      "check",
    ],
  ]
    .map(
      (c) =>
        `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`,
    )
    .join("");
  const rank = (r) => (r.priority === "مستعجل" ? 0 : 1);
  const list = all
    .filter(
      (r) =>
        filter === "all" ||
        (filter === "open"
          ? r.status !== LAB_ST.done
          : r.status === LAB_ST.done),
    )
    .filter(
      (r) =>
        !nq || norm(nameOf("patients", r.patient) + " " + r.id).includes(nq),
    )
    .sort((a, b) =>
      filter === "done"
        ? (b.doneAt || "").localeCompare(a.doneAt || "")
        : rank(a) - rank(b) || a.created.localeCompare(b.created),
    );
  $("rows").innerHTML = list.length
    ? list
        .map(
          (
            r,
          ) => `<tr><td>${r.id}</td><td>${esc(nameOf("patients", r.patient))}</td><td>${esc(nameOf("doctors", r.doctor))}</td>
    <td>${esc(r.items.map((i) => i.name).join("، "))}</td><td>${r.priority === "مستعجل" ? '<span class="badge red">مستعجل</span>' : '<span class="badge">عادي</span>'}</td>
    <td>${esc(timeText(r.created))}</td><td><span class="badge ${LAB_BADGE[r.status]}">${esc(r.status)}</span>${r.status !== LAB_ST.done && !labPayState(r).ok ? ' <span class="badge orange" title="لم تُسدَّد فاتورة الفحوصات">غير مسدّد</span>' : ""}</td>
    <td>${r.status === LAB_ST.new && (CAN_RES || can("lab.override")) ? `<button class="btn btn-warn btn-sm" data-recv="${r.id}">استلام العينة</button> ` : ""}
      ${r.status !== LAB_ST.done && CAN_RES ? `<button class="btn btn-success btn-sm" data-res="${r.id}">إدخال النتائج</button>` : ""}
      ${r.status === LAB_ST.done ? `<button class="btn btn-primary btn-sm" data-res="${r.id}">${CAN_RES ? "تعديل" : "عرض"}</button> <a class="btn btn-primary btn-sm" href="labprint.html?id=${r.id}">${icon("printer", 12)} طباعة</a>` : ""}</td></tr>`,
        )
        .join("")
    : emptyRow(
        8,
        "flask",
        filter === "open" ? "لا توجد طلبات في الطابور" : "لا توجد طلبات",
        "تظهر هنا طلبات الأطباء فور إرسالها",
        "",
        "",
      );
  hydrateIcons($("rows"));
}
$("seg").onclick = (e) => {
  const b = e.target.closest("[data-f]");
  if (!b) return;
  filter = b.dataset.f;
  document
    .querySelectorAll("#seg button")
    .forEach((x) => x.classList.toggle("on", x === b));
  render();
};
$("q").oninput = (e) => {
  q = e.target.value;
  render();
};
$("rows").onclick = (e) => {
  const rv = e.target.closest("[data-recv]"),
    rs = e.target.closest("[data-res]");
  if (rv) {
    // بوابة السداد: المستعجل يُستلم مع تحذير | العادي غير المسدّد يُمنع إلا لمن يملك lab.override
    const req = DB.find("labreqs", rv.dataset.recv),
      ps = labPayState(req),
      urgent = req && req.priority === "مستعجل",
      patch = { status: LAB_ST.run, receivedAt: nowIso() };
    if (!ps.ok) {
      if (!urgent && !can("lab.override")) {
        toast(ps.text + " — لا تُستلم العينة قبل السداد (المستعجل مستثنى)", "err", { ms: 7000 });
        return;
      }
      patch.payWarn = urgent ? "urgent" : "override";
      patch.payWarnBy = me().id;
      toast("تنبيه: " + ps.text, "info", { ms: 6000 });
    }
    DB.update("labreqs", rv.dataset.recv, patch);
    render();
    toast("تم استلام العينة", "ok");
  }
  if (rs) openRes(rs.dataset.res);
};
$("rClose").onclick = $("rCancel").onclick = () => closeModal("rModal");

function openRes(id) {
  cur = DB.find("labreqs", id);
  if (!cur) return;
  const ro = !CAN_RES;
  $("rTitle").textContent = `نتائج الطلب #${cur.id}`;
  $("rMsg").textContent = "";
  $("rBody").innerHTML = `${patientCard(cur.patient)}
    <div class="kv-grid"><div><span>الطبيب الطالب</span><b>${esc(nameOf("doctors", cur.doctor))}</b></div>${cur.clinical ? `<div><span>معلومات سريرية</span><b>${esc(cur.clinical)}</b></div>` : ""}</div>
    <div class="table-wrap"><table class="grid"><thead><tr><th>الفحص</th><th>النتيجة</th><th>الوحدة</th><th>المدى الطبيعي</th><th></th></tr></thead><tbody>${cur.items
      .map(
        (it, i) =>
          `<tr><td><b>${esc(it.name)}</b></td><td><input class="form-control" style="width:150px" data-i="${i}" ${it.kind === "text" ? "" : 'inputmode="decimal"'} value="${esc(it.result)}" ${ro ? "disabled" : ""}></td>
       <td>${esc(it.unit)}</td><td>${esc(rangeText(it))}</td><td id="fl${i}">${flagHtml(it.flag)}</td></tr>`,
      )
      .join("")}</tbody></table></div>`;
  $("rOk").hidden = $("rDraft").hidden = ro;
  openModal("rModal");
}
$("rBody").oninput = (e) => {
  const i = e.target.dataset && e.target.dataset.i;
  if (i == null) return;
  $("fl" + i).innerHTML = flagHtml(labFlag(cur.items[i], e.target.value));
};
function collect(requireAll) {
  const items = cur.items.map((x) => Object.assign({}, x));
  for (const inp of document.querySelectorAll("#rBody input[data-i]")) {
    const i = Number(inp.dataset.i),
      v = inp.value.trim();
    if (requireAll && !v) {
      $("rMsg").textContent = "أدخل نتيجة «" + items[i].name + "»";
      markInvalid(inp);
      return null;
    }
    if (
      v &&
      items[i].kind !== "text" &&
      isNaN(parseFloat(v.replace(",", ".")))
    ) {
      $("rMsg").textContent = "النتيجة يجب أن تكون رقماً: " + items[i].name;
      markInvalid(inp);
      return null;
    }
    items[i].result = v;
    items[i].flag = labFlag(items[i], v);
  }
  return items;
}
$("rDraft").onclick = () => {
  const items = collect(false);
  if (!items) return;
  DB.update("labreqs", cur.id, {
    items,
    status: cur.status === LAB_ST.new ? LAB_ST.run : cur.status,
  });
  closeModal("rModal");
  render();
  toast("تم حفظ النتائج مؤقتاً", "ok");
};
$("rOk").onclick = () => {
  const items = collect(true);
  if (!items) return;
  busyBtn($("rOk"), () => {
    const wasDone = cur.status === LAB_ST.done;
    DB.update("labreqs", cur.id, {
      items,
      status: LAB_ST.done,
      doneAt: nowIso(),
      doneBy: me().fullName,
      seen: false,
    });
    const abn = items.filter((i) => i.flag === "H" || i.flag === "L").length;
    notifyDoctor(cur.doctor, {
      type: "result",
      text: `${wasDone ? "عُدّلت" : "جاهزة"} نتائج الطلب #${cur.id} للمريض ${nameOf("patients", cur.patient)}${abn ? " — " + abn + " نتيجة خارج المدى" : ""}`,
      link: "visit.html?id=" + cur.visit + "#lab",
    });
    closeModal("rModal");
    render();
    toast("تم اعتماد النتائج وإشعار الطبيب", "ok");
  });
};
addEventListener("storage", render);
render();
