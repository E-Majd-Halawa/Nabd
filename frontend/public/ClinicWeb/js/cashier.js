buildLayout("cashier.html", "الصندوق");
const W = can("cash.write"); // الاستقبال يسجّل ويغلق | المدير يعرض فقط
const P = new URLSearchParams(location.search);
let tab = "pay";

document.querySelectorAll("#newPay,#newRet,#newExp").forEach((b) => (b.hidden = !W));
const fillMethods = (id) =>
  ($(id).innerHTML = PAY_METHODS.map((m) => `<option>${m}</option>`).join(""));
["pMeth", "rMeth", "eMeth"].forEach(fillMethods);
$("eCat").innerHTML = EXP_CATS.map((c) => `<option>${c}</option>`).join("");

const pat = (id) => esc(patName(id));
const inScope = (r) => {
  const s = $("scope").value;
  return s === "all" || (s === "open" ? !r.closeId : r.dateKey === today());
};
const hit = (q, r, extra) =>
  !q ||
  norm([pat(r.patient || 0), "#" + r.invoice, r.invoice, finNo.payment(r.id), finNo.refund(r.id), finNo.expense(r.id), extra || ""].join(" ")).includes(q);
const printLink = (type, id) =>
  `<a class="btn btn-primary btn-sm" href="receipt.html?type=${type}&id=${id}" title="طباعة">${icon("printer", 14)}</a>`;
const canVoid = (r) => W && !r.void && !r.closeId;

/* ---------- البطاقات العلوية (الفترة المفتوحة) ---------- */
function renderStats() {
  const last = finLastClose();
  const T = finTotals(finOpenItems(), last ? last.carry : 0);
  const cards = [
    ["المقبوضات (الفترة المفتوحة)", T.collected, "banknote"],
    ["المرتجعات", T.refunded, "undo"],
    ["المصاريف", T.spent, "cart"],
    ["النقد المتوقع في الدرج", T.expected, "receipt"],
  ];
  $("stats").innerHTML = cards
    .map(
      (c) =>
        `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${money(c[1])}</div><div class="l">${c[0]}</div></div>`,
    )
    .join("");
  $("nPay").textContent = T.nIn || "";
  $("nRet").textContent = T.nRef || "";
  $("nExp").textContent = T.nExp || "";
}

/* ---------- الجداول ---------- */
const tvPay = tableView({
  table: $("tPay"),
  onChange: () => renderPay(),
  keys: ["id", "id", "patient", "invoice", "method", "amount", "userName", "st", null],
  get: {
    id: (r) => Number(r.id),
    patient: (r) => nameOf("patients", r.patient),
    amount: (r) => Number(r.amount),
    st: (r) => (r.void ? 2 : r.closeId ? 1 : 0),
  },
});
const tvRet = tableView({
  table: $("tRet"),
  onChange: () => renderRet(),
  keys: ["id", "id", "patient", "invoice", null, "reason", "value", "amount", "method", "st", null],
  get: {
    id: (r) => Number(r.id),
    patient: (r) => nameOf("patients", r.patient),
    value: (r) => Number(r.value),
    amount: (r) => Number(r.amount),
    st: (r) => (r.closeId ? 1 : 0),
  },
});
const tvExp = tableView({
  table: $("tExp"),
  onChange: () => renderExp(),
  keys: ["id", "id", "category", "desc", "method", "amount", "userName", "st", null],
  get: {
    id: (r) => Number(r.id),
    amount: (r) => Number(r.amount),
    st: (r) => (r.void ? 2 : r.closeId ? 1 : 0),
  },
});
const Q = () => norm($("q").value.trim());
const sumNote = (rows, f) => finNum(rows.filter(f || finLive).reduce((s, r) => s + Number(r.amount), 0));

function renderPay() {
  const q = Q();
  const rows = DB.get("payments").filter((r) => inScope(r) && hit(q, r, r.note));
  const list = tvPay.process(rows.reverse());
  $("bPay").innerHTML = list.length
    ? list
        .map(
          (r) => `<tr class="${r.void ? "muted" : ""}"><td><b>${finNo.payment(r.id)}</b>${r.auto ? ' <span class="badge gray" title="سُجّل تلقائياً من الفاتورة">تلقائي</span>' : ""}</td><td>${esc(r.date)}</td><td>${pat(r.patient)}</td>
      <td><a href="report.html?id=${r.invoice}">#${r.invoice}</a></td><td>${esc(r.method)}</td><td>${r.void ? `<s>${money(r.amount)}</s>` : money(r.amount)}</td><td>${esc(r.userName || "")}</td><td>${finState(r)}</td>
      <td>${printLink("payment", r.id)} ${canVoid(r) ? `<button class="btn btn-danger btn-sm" data-void-pay="${r.id}">إلغاء</button>` : ""}</td></tr>`,
        )
        .join("")
    : emptyRow(9, "banknote", "لا توجد دفعات", W ? "اضغط «دفعة جديدة» أو سدّد من صفحة الفواتير" : "ستظهر هنا السندات", "", "");
}
function renderRet() {
  const q = Q();
  const rows = DB.get("refunds").filter((r) => inScope(r) && hit(q, r, r.reason));
  const list = tvRet.process(rows.reverse());
  $("bRet").innerHTML = list.length
    ? list
        .map(
          (r) => `<tr><td><b>${finNo.refund(r.id)}</b>${r.auto ? ' <span class="badge gray" title="تعديل تلقائي من تسوية الفاتورة">تلقائي</span>' : ""}</td><td>${esc(r.date)}</td><td>${pat(r.patient)}</td>
      <td><a href="report.html?id=${r.invoice}">#${r.invoice}</a></td><td>${(r.lines || []).map((l) => esc(l.name) + " ×" + l.qty).join("، ") || "—"}</td><td>${esc(r.reason)}</td>
      <td>${money(r.value)}</td><td>${money(r.amount)}</td><td>${esc(r.method)}</td><td>${finState(r)}</td><td>${printLink("refund", r.id)}</td></tr>`,
        )
        .join("")
    : emptyRow(11, "undo", "لا توجد مرتجعات", W ? "اضغط «مرتجع جديد» لإرجاع بند أو رد مبلغ" : "", "", "");
}
function renderExp() {
  const q = Q();
  const rows = DB.get("expenses").filter((r) => inScope(r) && (!q || norm([r.category, r.desc, r.ref, finNo.expense(r.id)].join(" ")).includes(q)));
  const list = tvExp.process(rows.reverse());
  $("bExp").innerHTML = list.length
    ? list
        .map(
          (r) => `<tr class="${r.void ? "muted" : ""}"><td><b>${finNo.expense(r.id)}</b></td><td>${esc(r.date)}</td><td>${esc(r.category)}</td><td>${esc(r.desc)}${r.ref ? ' <span class="muted">(' + esc(r.ref) + ")</span>" : ""}</td>
      <td>${esc(r.method)}</td><td>${r.void ? `<s>${money(r.amount)}</s>` : money(r.amount)}</td><td>${esc(r.userName || "")}</td><td>${finState(r)}</td>
      <td>${printLink("expense", r.id)} ${canVoid(r) ? `<button class="btn btn-danger btn-sm" data-void-exp="${r.id}">إلغاء</button>` : ""}</td></tr>`,
        )
        .join("")
    : emptyRow(9, "cart", "لا توجد مصاريف", W ? "اضغط «مصروف جديد»" : "", "", "");
}

/* ---------- إغلاق الصندوق ---------- */
function renderClose() {
  const last = finLastClose();
  const opening = last ? last.carry : 0;
  const T = finTotals(finOpenItems(), opening);
  const n = T.nIn + T.nRef + T.nExp;
  const row = (l, v, strong) =>
    `<div style="display:flex;justify-content:space-between;gap:12px;padding:9px 4px;border-bottom:1px ${strong ? "solid" : "dashed"} var(--line);${strong ? "font-size:1.1em;font-weight:700" : ""}"><span>${l}</span><b>${money(v)}</b></div>`;
  const other = PAY_METHODS.filter((m) => m !== "نقد")
    .map((m) => {
      const o = T.other[m];
      return `<tr><td>${m}</td><td>${money(o.in)}</td><td>${money(o.refunds)}</td><td>${money(o.expenses)}</td><td><b>${money(finNum(o.in - o.refunds - o.expenses))}</b></td></tr>`;
    })
    .join("");
  $("closeCard").innerHTML = `
    <h3>إغلاق الصندوق ${n ? `<span class="badge orange">${n} حركة مفتوحة</span>` : '<span class="badge gray">لا حركات مفتوحة</span>'}</h3>
    <div class="grid-2" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:18px">
      <div style="min-width:0"><h4 class="sub-h" style="margin-top:0">حساب الدرج (نقد فقط)</h4>
        ${row("رصيد الافتتاح" + (last ? " (مرحَّل من " + finNo.close(last.id) + ")" : ""), T.opening)}
        ${row("＋ دفعات نقدية (" + T.nIn + ")", T.cashIn)}
        ${row("− مرتجعات نقدية (" + T.nRef + ")", T.cashRefunds)}
        ${row("− مصاريف نقدية (" + T.nExp + ")", T.cashExpenses)}
        ${row("= المتوقع في الدرج", T.expected, true)}
      </div>
      <div class="table-wrap" style="min-width:0"><table class="grid" style="width:100%"><thead><tr><th>غير نقدي</th><th>قبض</th><th>مرتجع</th><th>مصروف</th><th>الصافي</th></tr></thead><tbody>${other}</tbody></table>
        <p class="muted" style="margin:8px 4px 0">صافي كل الطرق للفترة: <b>${money(T.net)}</b> (مقبوض ${money(T.collected)} − مرتجع ${money(T.refunded)} − مصاريف ${money(T.spent)})</p></div>
    </div>
    ${W ? `<div class="form-grid" style="margin-top:16px">
      <div class="form-group"><label>رصيد الافتتاح</label><input class="form-control" id="cOpen" type="number" min="0" step="0.01" value="${opening}" ${last ? "readonly" : ""}></div>
      <div class="form-group"><label>المبلغ المعدود في الدرج</label><input class="form-control" id="cCount" type="number" min="0" step="0.01" placeholder="عدّ النقد الفعلي"></div>
      <div class="form-group"><label>الفرق</label><input class="form-control" id="cDiff" readonly value="—"></div>
      <div class="form-group"><label>مورَّد للبنك / مسحوب (اختياري)</label><input class="form-control" id="cDep" type="number" min="0" step="0.01" value="0"></div>
      <div class="form-group"><label>يُرحَّل للفترة القادمة</label><input class="form-control" id="cCarry" readonly value="—"></div>
      <div class="form-group" style="grid-column:1/-1"><label>ملاحظة (إلزامية عند وجود فرق)</label><input class="form-control" id="cNote" maxlength="200"></div>
    </div>
    <div class="msg err" id="cMsg"></div>
    <div class="actions"><button class="btn btn-success" id="cOk" type="button"><i data-icon="check"></i> إغلاق الصندوق</button></div>` : '<p class="muted">الإغلاق من صلاحية الاستقبال (عرض فقط).</p>'}`;
  hydrateIcons($("closeCard"));
  const closes = DB.get("cashcloses").slice().reverse();
  $("bClose").innerHTML = closes.length
    ? closes
        .map(
          (c) => `<tr><td><b>${finNo.close(c.id)}</b></td><td>${esc(c.date)}</td><td>${esc(c.from)}${c.from !== c.to ? " → " + esc(c.to) : ""}</td><td>${money(c.expected)}</td><td>${money(c.counted)}</td>
      <td>${c.diff === 0 ? '<span class="badge green">مطابق</span>' : `<span class="badge ${c.diff < 0 ? "red" : "orange"}">${c.diff > 0 ? "+" : ""}${money(c.diff)}</span>`}</td>
      <td>${money(c.deposit)}</td><td>${money(c.carry)}</td><td>${esc(c.userName || "")}</td><td>${printLink("close", c.id)}</td></tr>`,
        )
        .join("")
    : emptyRow(10, "lock", "لا توجد إغلاقات بعد", "بعد أول إغلاق يظهر السجل هنا", "", "");
  if (!W) return;
  const upd = () => {
    const c = $("cCount").value;
    const diff = c === "" ? null : finNum(Number(c) - finNum(Number($("cOpen").value) + T.cashIn - T.cashRefunds - T.cashExpenses));
    $("cDiff").value = diff === null ? "—" : (diff > 0 ? "+" : "") + money(diff);
    $("cDiff").style.color = diff ? "var(--danger, #c0392b)" : "";
    $("cCarry").value = c === "" ? "—" : money(finNum(Number(c) - (Number($("cDep").value) || 0)));
  };
  ["cOpen", "cCount", "cDep"].forEach((id) => ($(id).oninput = upd));
  $("cOk").onclick = () => {
    const r = closeCash({ opening: $("cOpen").value, counted: $("cCount").value, deposit: $("cDep").value, note: $("cNote").value });
    if (!r.ok) {
      $("cMsg").textContent = r.msg;
      return markInvalid($(/المعدود|فرق/.test(r.msg) ? "cCount" : "cDep"));
    }
    toast("تم إغلاق الصندوق " + finNo.close(r.rec.id), "ok", {
      action: "طباعة",
      onAction: () => (location.href = "receipt.html?type=close&id=" + r.rec.id),
      ms: 9000,
    });
    renderAll();
  };
}

function renderAll() {
  renderStats();
  renderPay();
  renderRet();
  renderExp();
  renderClose();
}

/* ---------- التبويبات ---------- */
function setTab(t) {
  tab = t;
  document.querySelectorAll("#tabs .chip").forEach((c) => {
    const on = c.dataset.t === t;
    c.classList.toggle("on", on);
    c.setAttribute("aria-selected", on);
  });
  ["pay", "ret", "exp", "close"].forEach((k) => ($("p-" + k).hidden = k !== t));
  $("scope").hidden = $("q").hidden = t === "close";
  try {
    sessionStorage.setItem("cash_tab", t);
  } catch (e) {}
}
$("tabs").onclick = (e) => {
  const c = e.target.closest(".chip");
  if (c) setTab(c.dataset.t);
};
$("scope").onchange = () => {
  [tvPay, tvRet, tvExp].forEach((v) => v.resetPage());
  renderAll();
};
$("q").oninput = () => {
  [tvPay, tvRet, tvExp].forEach((v) => v.resetPage());
  renderAll();
};
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => closeModal(b.dataset.close)));

/* ---------- دفعة جديدة ---------- */
const invLabel = (i) => `#${i.id} — ${patName(i.patient)} — متبقي ${money(invRemaining(i))}`;
function fillPayInv() {
  const cur = $("pInv").value;
  $("pInv").innerHTML = '<option value="">-- اختر الفاتورة --</option>' + finPayable().map((i) => `<option value="${i.id}">${esc(invLabel(i))}</option>`).join("");
  $("pInv").value = cur;
}
combobox($("pInv"), { refill: fillPayInv });
const kv = (a) => a.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
function invInfo(i) {
  return kv([
    ["المجموع", money(i.sum)],
    ["الخصم", money(i.discount || 0)],
    ["المرتجع", money(i.returned || 0)],
    ["المدفوع", money(i.paid || 0)],
    ["المتبقي", money(invRemaining(i))],
  ]);
}
$("pInv").onchange = () => {
  const i = DB.find("invoices", $("pInv").value);
  $("pInfo").innerHTML = i ? invInfo(i) : "";
  $("pAmt").value = i ? invRemaining(i) : "";
};
function openPay(id) {
  if (!W) return;
  fillPayInv();
  $("pInv").value = id || "";
  $("pInv").onchange();
  $("pMeth").value = "نقد";
  $("pNote").value = "";
  $("pMsg").textContent = "";
  openModal("mPay");
}
$("newPay").onclick = () => openPay();
$("pFull").onclick = () => {
  const i = DB.find("invoices", $("pInv").value);
  if (i) $("pAmt").value = invRemaining(i);
};
$("pOk").onclick = () => {
  if (!W) return;
  const r = addPayment($("pInv").value, $("pAmt").value, { method: $("pMeth").value, note: $("pNote").value.trim() });
  if (!r.ok) {
    $("pMsg").textContent = r.msg;
    return markInvalid($(/الفاتورة/.test(r.msg) && !/المتبقي/.test(r.msg) ? "pInv" : "pAmt"));
  }
  closeModal("mPay");
  setTab("pay");
  renderAll();
  toast("تم حفظ السند " + finNo.payment(r.rec.id), "ok", {
    action: "طباعة",
    onAction: () => (location.href = "receipt.html?type=payment&id=" + r.rec.id),
    ms: 8000,
  });
};
$("bPay").onclick = async (e) => {
  const b = e.target.closest("[data-void-pay]");
  if (!b || !W) return;
  const reason = await askReason({
    title: "إلغاء السند",
    hint: "سيُخصم مبلغ السند من مدفوع الفاتورة.",
    label: "سبب الإلغاء",
    okText: "تأكيد الإلغاء",
    chips: ["خطأ في المبلغ", "سند مكرر", "طلب المريض", "طريقة دفع خاطئة"],
    empty: "اكتب سبب الإلغاء",
  });
  if (reason === null) return;
  const r = voidPayment(b.dataset.voidPay, reason);
  toast(r.ok ? "أُلغي السند" : r.msg, r.ok ? "ok" : "err");
  renderAll();
};

/* ---------- مرتجع جديد ---------- */
let retInv = null,
  retRows = [];
function fillRetInv() {
  const cur = $("rInv").value;
  const list = DB.get("invoices")
    .filter((i) => i.situation !== "ملغية" && (Number(i.paid || 0) > 0 || (i.items || []).length))
    .reverse();
  $("rInv").innerHTML =
    '<option value="">-- اختر الفاتورة --</option>' +
    list.map((i) => `<option value="${i.id}">${esc(`#${i.id} — ${patName(i.patient)} — مدفوع ${money(i.paid || 0)}`)}</option>`).join("");
  $("rInv").value = cur;
}
combobox($("rInv"), { refill: fillRetInv });
function retCalc(fromLines) {
  if (!retInv) return;
  const value = retRows.reduce((s, r) => s + r.price * (Number(r.qty) || 0), 0);
  const max = finOverpaid(retInv, value);
  if (fromLines) $("rCash").value = max;
  $("rInfo").innerHTML = kv([
    ["قيمة البنود المرتجعة", money(finNum(value))],
    ["المدفوع حالياً", money(retInv.paid || 0)],
    ["أقصى مبلغ يُردّ", money(max)],
  ]);
  $("rCash").max = max;
}
function renderRetLines() {
  retRows = [];
  if (!retInv) {
    $("rLines").innerHTML = "";
    $("rInfo").innerHTML = "";
    return;
  }
  const lines = (retInv.items || []).map((l) => ({ l, left: Number(l.qty) - finReturnedQty(retInv, l) })).filter((x) => x.left > 0);
  lines.forEach(({ l }, i) => retRows.push({ key: finLineKey(l), name: l.name, price: Number(l.price), qty: 0 }));
  $("rLines").innerHTML = lines.length
    ? `<table class="grid"><thead><tr><th>البند</th><th>السعر</th><th>المتاح للإرجاع</th><th>كمية المرتجع</th></tr></thead><tbody>${lines
        .map(({ l, left }, i) => `<tr><td>${esc(l.name)}</td><td>${money(l.price)}</td><td>${left}</td><td><input class="form-control" style="max-width:90px" type="number" min="0" max="${left}" value="0" data-ri="${i}"></td></tr>`)
        .join("")}</tbody></table>`
    : '<p class="muted">لا توجد بنود قابلة للإرجاع — يمكنك رد مبلغ مدفوع زائد فقط.</p>';
}
$("rLines").oninput = (e) => {
  const i = e.target.dataset.ri;
  if (i == null) return;
  const max = Number(e.target.max);
  let v = Math.floor(Number(e.target.value) || 0);
  v = Math.min(Math.max(0, v), max);
  retRows[i].qty = v;
  retCalc(true);
};
$("rLines").onchange = (e) => {
  if (e.target.dataset.ri != null) e.target.value = retRows[e.target.dataset.ri].qty;
};
$("rCash").oninput = () => {};
$("rInv").onchange = () => {
  retInv = DB.find("invoices", $("rInv").value) || null;
  renderRetLines();
  retCalc(true);
};
function openRet(id) {
  if (!W) return;
  fillRetInv();
  $("rInv").value = id || "";
  $("rInv").onchange();
  $("rMeth").value = "نقد";
  $("rReason").value = "";
  $("rMsg").textContent = "";
  openModal("mRet");
}
$("newRet").onclick = () => openRet();
$("rOk").onclick = () => {
  if (!W) return;
  const r = addRefund($("rInv").value, {
    lines: retRows.filter((x) => x.qty > 0),
    cash: $("rCash").value || 0,
    method: $("rMeth").value,
    reason: $("rReason").value,
  });
  if (!r.ok) {
    $("rMsg").textContent = r.msg;
    return markInvalid($(/سبب/.test(r.msg) ? "rReason" : /الفاتورة$/.test(r.msg) ? "rInv" : "rCash"));
  }
  closeModal("mRet");
  setTab("ret");
  renderAll();
  toast("تم حفظ المرتجع " + finNo.refund(r.rec.id), "ok", {
    action: "طباعة",
    onAction: () => (location.href = "receipt.html?type=refund&id=" + r.rec.id),
    ms: 8000,
  });
};

/* ---------- مصروف جديد ---------- */
$("newExp").onclick = () => {
  if (!W) return;
  ["eAmt", "eRef", "eDesc"].forEach((id) => ($(id).value = ""));
  $("eCat").selectedIndex = 0;
  $("eMeth").value = "نقد";
  $("eMsg").textContent = "";
  openModal("mExp");
};
$("eOk").onclick = () => {
  if (!W) return;
  const r = addExpense({ category: $("eCat").value, amount: $("eAmt").value, method: $("eMeth").value, desc: $("eDesc").value, ref: $("eRef").value.trim() });
  if (!r.ok) {
    $("eMsg").textContent = r.msg;
    return markInvalid($(/الوصف/.test(r.msg) ? "eDesc" : "eAmt"));
  }
  closeModal("mExp");
  setTab("exp");
  renderAll();
  toast("تم حفظ المصروف " + finNo.expense(r.rec.id), "ok");
};
$("bExp").onclick = async (e) => {
  const b = e.target.closest("[data-void-exp]");
  if (!b || !W) return;
  const reason = await askReason({
    title: "إلغاء المصروف",
    label: "سبب الإلغاء",
    okText: "تأكيد الإلغاء",
    chips: ["خطأ في المبلغ", "مصروف مكرر", "لم يتم الصرف"],
    empty: "اكتب سبب الإلغاء",
  });
  if (reason === null) return;
  const r = voidExpense(b.dataset.voidExp, reason);
  toast(r.ok ? "أُلغي المصروف" : r.msg, r.ok ? "ok" : "err");
  renderAll();
};

/* ---------- بدء ---------- */
try {
  const t = P.get("tab") || sessionStorage.getItem("cash_tab");
  if (["pay", "ret", "exp", "close"].includes(t)) tab = t;
} catch (e) {}
setTab(P.get("ret") ? "ret" : P.get("pay") ? "pay" : tab);
renderAll();
hydrateIcons();
if (P.get("pay")) openPay(P.get("pay"));
else if (P.get("ret")) openRet(P.get("ret"));
