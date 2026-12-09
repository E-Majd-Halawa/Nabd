buildLayout("invoice.html", "الفواتير");
const W = can("invoices.write"); // الاستقبال فقط يُنشئ ويُسوّي الفواتير؛ المدير يعرض فقط
if (!W) {
  $("newPanel").remove();
  $("newBtn").hidden = true;
}
let lines = [];
let lastSavedId = null;

const fillPat = () => fillPatients($("iPat"), "-- اختر المريض --");
const fillDoc = () => fillDoctors($("iDoc"), { activeOnly: true });
fillPat();
fillDoc();
combobox($("iPat"), { refill: fillPat });
combobox($("iDoc"), { refill: fillDoc });
fillSelect($("iClinic"), "clinics", { activeOnly: true });
fillSelect($("sSel"), "services");

function radio(name) {
  return document.querySelector(`input[name="${name}"]:checked`).value;
}

function newInvoice() {
  lines = [];
  $("iId").value = DB.nextId("invoices");
  $("iUser").value = currentUser().name;
  $("iDate").value = nowText();
  $("tDisc").value = 0;
  $("tPaid").value = 0;
  $("msg").className = "msg";
  $("msg").textContent = "";
  $("tPaid").classList.remove("invalid");
  $("tDisc").classList.remove("invalid");
  showPrice();
  renderLines();
}

// جلب سعر الخدمة المختارة (service_cost)
function showPrice() {
  const s = DB.find("services", $("sSel").value);
  $("sPrice").value = s ? s.price : 0;
}
$("sSel").onchange = showPrice;

// حساب المجموع والصافي (sum)
// due = المستحق قبل الدفع (المجموع - الخصم)؛ net = المتبقي بعد الدفع.
function calc() {
  const total = lines.reduce((s, l) => s + l.sum, 0);
  const disc = Number($("tDisc").value) || 0,
    paid = Number($("tPaid").value) || 0;
  const due = Math.max(0, total - disc);
  const net = Math.max(0, due - paid);
  tweenInput($("tSum"), total);
  tweenInput($("tNet"), net); // حركة عدّ سريعة
  return { total, disc, paid, due, net };
}
$("tDisc").oninput = $("tPaid").oninput = calc;

// إضافة سطر للفاتورة (AddNewRecordRowToGrid)
$("addLine").onclick = () => {
  const s = DB.find("services", $("sSel").value);
  const qty = Number($("sQty").value);
  if (!s) return toast("اختر الخدمة", "err");
  if (!qty || qty < 1) return toast("أدخل العدد", "err");
  lines.push({ name: s.name, price: s.price, qty: qty, sum: s.price * qty });
  $("sQty").value = 1;
  renderLines();
  const last = $("lines").lastElementChild;
  if (last) last.classList.add("new");
};

function renderLines() {
  $("lines").innerHTML = lines.length
    ? lines
        .map(
          (l, i) =>
            `<tr><td>${esc(l.name)}</td><td>${money(l.price)}</td><td>${l.qty}</td><td>${money(l.sum)}</td>
     <td><button class="btn btn-danger btn-sm" data-i="${i}">حذف</button></td></tr>`,
        )
        .join("")
    : emptyRow(
        5,
        "receipt",
        "لم تُضف خدمات بعد",
        "اختر خدمة واضغط «إضافة خدمة»",
        "",
        "",
      );
  calc();
}
$("lines").onclick = (e) => {
  if (e.target.dataset.i != null)
    removeRow(e.target, () => {
      lines.splice(Number(e.target.dataset.i), 1);
      renderLines();
    });
};

// حفظ الفاتورة مع تفاصيلها (BulkInsertToDataBase)
// أخطاء الدفع تظهر فقط بعد التأكد من وجود المريض والخدمات، ولا تُمسح الخدمات المُدخلة.
function showPayError(text, el) {
  const msg = $("msg");
  msg.className = "msg err";
  msg.textContent = text;
  markInvalid(el);
  el.focus();
}
$("saveBtn").onclick = () => {
  if (!W) return;
  const msg = $("msg");
  if (!$("iPat").value) {
    msg.className = "msg err";
    msg.textContent = "اختر المريض";
    markInvalid($("iPat"));
    return;
  }
  if (!lines.length) {
    msg.className = "msg err";
    msg.textContent = "أضف خدمة واحدة على الأقل";
    markInvalid($("sSel"));
    return;
  }
  const { disc, paid, due, net } = calc();
  if (disc < 0 || paid < 0) {
    return showPayError("قيمة الخصم أو المدفوع غير صحيحة", paid < 0 ? $("tPaid") : $("tDisc"));
  }
  // نقد = يجب سداد كامل المستحق (المجموع - الخصم).
  if (radio("pay") === "نقد" && paid < due) {
    const need = due - paid;
    return showPayError("يرجى إكمال الدفع — المبلغ المطلوب: " + money(need), $("tPaid"));
  }
  // إغلاق الفاتورة لا يصح مع وجود متبقٍّ (أي نوع دفع).
  if (radio("st") === "مغلقة" && net > 0) {
    return showPayError(
      "لا يمكن إغلاق الفاتورة قبل سداد كامل المبلغ — المتبقي: " + money(net),
      $("tPaid"),
    );
  }
  busyBtn($("saveBtn"), saveInvoice);
};

function saveInvoice() {
  const msg = $("msg");
  if (consultFor && !$("iDoc").value) {
    msg.className = "msg err";
    msg.textContent = "اختر الطبيب";
    markInvalid($("iDoc"));
    return;
  }
  const { total, disc, paid, net } = calc(); // قيم رقمية مباشرة (لا تعتمد على حقل يتحرك)
  const inv = DB.insert("invoices", {
    id: Number($("iId").value),
    date: $("iDate").value,
    dateKey: today(),
    user: currentUser().id,
    type: radio("pay"),
    situation: radio("st"),
    patient: Number($("iPat").value),
    doctor: Number($("iDoc").value),
    clinic: Number($("iClinic").value),
    sum: total,
    discount: disc,
    paid,
    net,
    items: lines,
    ...(consultFor ? { pre: true, ...(consultAppt ? { appt: Number(consultAppt) } : {}) } : {}), // فاتورة كشف مسبقة: تُربط بزيارة المريض لاحقاً (flow.js → syncInvoice)
  });
  consultFor = null; consultAppt = null;
  lastSavedId = inv.id;
  if (inv.paid > 0)
    logPayment(inv, inv.paid, { auto: true, method: "نقد", note: "دفعة عند إنشاء الفاتورة" }); // سند قبض للصندوق
  msg.className = "msg ok";
  msg.textContent = "تم الحفظ";
  toast("تم حفظ الفاتورة رقم " + inv.id, "ok");
  tv.focusId(inv.id);
  renderSaved();
  flashRow($("saved"), inv.id);
  newInvoice();
  setPanel(false);
}

$("reportBtn").onclick = () => {
  const id = lastSavedId || (DB.get("invoices").slice(-1)[0] || {}).id;
  if (!id) return toast("لا توجد فاتورة محفوظة", "err");
  location.href = "report.html?id=" + id;
};

/* ---------- القائمة: علامات السداد والصيدلية + إخفاء القديمة ---------- */
const AR_D = "٠١٢٣٤٥٦٧٨٩",
  pad2 = (n) => String(n).padStart(2, "0");
// يوم الفاتورة (yyyy-mm-dd): dateKey للجديدة، وللقديمة من الزيارة أو من نص التاريخ
function invDay(i) {
  if (i.dateKey) return i.dateKey;
  const v = i.visit && DB.find("visits", i.visit);
  if (v && v.date) return v.date;
  const t = String(i.date || "")
    .replace(/[٠-٩]/g, (d) => AR_D.indexOf(d))
    .replace(/[\u200e\u200f]/g, "");
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + "-" + pad2(m[2]) + "-" + pad2(m[1]);
  return "";
}
const isRxLine = (l) => l.src === "rx" || /^دواء:/.test(l.name || "");
const isPharm = (i) => (i.items || []).some(isRxLine);
const pharmSum = (i) =>
  (i.items || []).filter(isRxLine).reduce((t, l) => t + Number(l.sum || 0), 0);
function payState(i) {
  if (i.situation === "ملغية") return "cancel";
  if (invRemaining(i) <= 0) return "paid";
  return Number(i.paid || 0) > 0 ? "part" : "unpaid";
}
// قديمة = من يوم سابق وانتهى أمرها (مسدّدة أو ملغية). غير المسدّدة تبقى ظاهرة دائماً.
const isOld = (i) => {
  const d = invDay(i);
  return !!d && d < today() && ["paid", "cancel"].includes(payState(i));
};
const payBadge = (i) =>
  ({
    paid: `<span class="badge green">${icon("check", 12)} مسدّدة</span>`,
    part: `<span class="badge orange">جزئي — متبقي ${money(invRemaining(i))}</span>`,
    cancel: '<span class="badge gray">ملغية</span>',
    unpaid: '<span class="badge red">غير مسدّدة</span>',
  })[payState(i)];
const srcBadge = (i) =>
  (isPharm(i)
    ? `<span class="badge purple" title="تتضمن أدوية من الصيدلية بقيمة ${money(pharmSum(i))}">${icon("pill", 12)} صيدلية ${money(pharmSum(i))}</span> `
    : "") +
  (i.auto
    ? '<span class="badge blue" title="جُمعت تلقائياً من الزيارة">تلقائية</span>'
    : '<span class="badge gray">يدوية</span>');

let showOld = sessionStorage.getItem("inv_old") === "1",
  fltr = "all";
const PAY_ORDER = { unpaid: 0, part: 1, paid: 2, cancel: 3 };
const tv = tableView({
  table: document.querySelector("#saved").closest("table"),
  onChange: () => renderSaved(),
  keys: ["id", "id", "patient", "rem", "type", "situation", "pay", "src", null],
  get: {
    id: (r) => Number(r.id),
    patient: (r) => nameOf("patients", r.patient),
    rem: (r) => invRemaining(r),
    pay: (r) => PAY_ORDER[payState(r)],
    src: (r) => (isPharm(r) ? 0 : 1),
  },
});

let onlyId = null; // ?open=ID: عرض فاتورة واحدة (يُلغى عند البحث أو التصفية)
function renderSaved() {
  const all = DB.get("invoices").slice().reverse();
  const q = norm($("q").value.trim());
  const visible = all.filter((i) => showOld || q || onlyId != null || !isOld(i));
  const hiddenOld = all.length - visible.length;
  const hit = (i) =>
    onlyId != null ? String(i.id) === onlyId : !q ||
    norm(
      "#" + i.id + " " + i.id + " " + nameOf("patients", i.patient),
    ).includes(q);
  const base = visible.filter(hit);
  const F = {
    all: () => true,
    unpaid: (i) => ["unpaid", "part"].includes(payState(i)),
    paid: (i) => payState(i) === "paid",
    pharm: isPharm,
  };
  $("cAll").textContent = base.length;
  $("cUnpaid").textContent = base.filter(F.unpaid).length;
  $("cPaid").textContent = base.filter(F.paid).length;
  $("cPharm").textContent = base.filter(F.pharm).length;
  document.querySelectorAll("#chips .chip").forEach((c) => {
    const on = c.dataset.f === fltr;
    c.classList.toggle("on", on);
    c.setAttribute("aria-pressed", on);
  });
  $("oldBtn").setAttribute("aria-pressed", showOld);
  $("oldBtn").classList.toggle("on", showOld);
  $("oldTxt").textContent = showOld
    ? "إخفاء الفواتير القديمة"
    : "عرض الفواتير القديمة" + (hiddenOld ? " (" + hiddenOld + ")" : "");
  $("listTitle").textContent = showOld
    ? "كل الفواتير"
    : "فواتير اليوم والمستحقة";
  $("listNote").textContent = showOld
    ? "تشمل الفواتير القديمة المسدّدة"
    : hiddenOld
      ? hiddenOld + " فاتورة قديمة مسدّدة مخفية"
      : "";
  const list = tv.process(base.filter(F[fltr]));
  $("saved").innerHTML = list.length
    ? list
        .map((i) => {
          const st = payState(i);
          return `<tr class="${st === "paid" ? "inv-paid" : ""} ${isPharm(i) ? "inv-pharm" : ""}"><td>${i.id}</td><td>${esc(i.date)}</td><td class="pt-name"><div class="pt-wrap"><span class="pt-n">${esc(patName(i.patient))}${isFullName(patName(i.patient)) ? "" : ' <span class="badge warn-name" title="عدّل اسم المريض من صفحة المرضى">اسم غير كامل</span>'}</span> <small>ملف #${esc(i.patient)}</small></div></td>
     <td>${st === "cancel" ? "—" : money(invRemaining(i))}</td><td>${esc(i.type)}</td><td>${esc(i.situation)}</td><td>${payBadge(i)}</td><td>${srcBadge(i)}</td>
     <td><a class="btn btn-primary btn-sm" href="report.html?id=${i.id}">تقرير</a>
         ${
           W && st !== "cancel"
             ? `${st !== "paid" ? `<a class="btn btn-success btn-sm" href="cashier.html?pay=${i.id}">دفعة</a> ` : ""}${Number(i.paid || 0) > 0 || (i.items || []).length ? `<a class="btn btn-gray btn-sm" href="cashier.html?ret=${i.id}">مرتجع</a> ` : ""}`
             : ""
         }${
           W
             ? `<button class="btn btn-warn btn-sm" data-settle="${i.id}">تسوية</button>
         <button class="btn btn-danger btn-sm" data-del="${i.id}">حذف</button>`
             : ""
         }</td></tr>`;
        })
        .join("")
    : emptyRow(
        9,
        "receipt",
        q || fltr !== "all" ? "لا نتائج مطابقة" : "لا توجد فواتير لليوم",
        q || fltr !== "all"
          ? "جرّب تغيير التصفية"
          : hiddenOld
            ? "اضغط «عرض الفواتير القديمة» لرؤية السابقة"
            : "ستظهر هنا الفواتير بعد حفظها",
        "",
        "",
      );
}
$("saved").onclick = (e) => {
  if (!W) return;
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.settle) return openSettle(b.dataset.settle);
  const id = b.dataset.del;
  if (id)
    deleteWithUndo({
      btn: b,
      table: "invoices",
      id,
      render: renderSaved,
      view: tv,
      tbody: $("saved"),
    });
};
$("oldBtn").onclick = () => {
  showOld = !showOld;
  sessionStorage.setItem("inv_old", showOld ? "1" : "0");
  tv.resetPage();
  renderSaved();
};
$("chips").onclick = (e) => {
  const c = e.target.closest(".chip");
  if (!c) return;
  fltr = c.dataset.f;
  onlyId = null;
  tv.resetPage();
  renderSaved();
};
$("q").oninput = () => {
  onlyId = null;
  tv.resetPage();
  renderSaved();
};

// زر «فاتورة جديدة»: يفتح/يغلق نموذج الإضافة (مخفي افتراضياً ليبقى الاستقبال على قائمة الفواتير)
function setPanel(open) {
  if (!W) return;
  $("newPanel").hidden = !open;
  $("newBtn").setAttribute("aria-expanded", open);
  $("newBtn").classList.toggle("on", open);
  if (open) {
    newInvoice();
    $("newPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
$("newBtn").onclick = () => setPanel($("newPanel").hidden);
$("closeNew").onclick = () => setPanel(false);

renderSaved();

/* ---------- فاتورة الكشف عند تسجيل مريض جديد (invoice.html?newFor=رقم_المريض) ---------- */
let consultFor = null, consultAppt = null;
$("iDoc").addEventListener("change", () => {
  const d = DB.find("doctors", $("iDoc").value);
  if (d && d.clinic) $("iClinic").value = d.clinic; // العيادة تتبع الطبيب
});
(function startConsult() {
  const pid = new URLSearchParams(location.search).get("newFor");
  if (!pid || !W) return;
  const docParam = new URLSearchParams(location.search).get("doc");
  consultAppt = new URLSearchParams(location.search).get("appt") || null;   // موعد الحجز الأونلاين الذي تُحصَّل رسومه
  history.replaceState(null, "", "invoice.html"); // لا تُعاد التعبئة عند التحديث
  const p = DB.find("patients", pid);
  const svc = DB.get("services").find((s) => s.name === "كشف");
  if (!p) return;
  setPanel(true);
  $("iPat").value = p.id;
  if (svc) {
    $("sSel").value = svc.id;
    showPrice();
    lines.push({ name: svc.name, price: Number(svc.price), qty: 1, sum: Number(svc.price), src: "visit" });
    renderLines();
  }
  consultFor = p.id;
  const docId = docParam; // الطبيب الذي حُجز عنده
  const bookedDoc = docId && DB.find("doctors", docId);
  if (bookedDoc) {
    $("iDoc").value = String(bookedDoc.id);
    if ($("iDoc")._combo && $("iDoc")._combo.sync) $("iDoc")._combo.sync();
    $("iDoc").dispatchEvent(new Event("change"));
  }
  $("msg").className = "msg ok";
  $("msg").textContent = "فاتورة كشف للمريض الجديد " + patName(p.id) + (bookedDoc ? " — الطبيب من الحجز، راجع ثم احفظ." : " — اختر الطبيب ثم احفظ.");
  toast("تم تسجيل المريض — هذه فاتورة الكشف", "ok");
})();

/* ---------- تسوية الفاتورة (خصم / دفع / إغلاق) — للفواتير التلقائية والعادية ---------- */
let settleId = null;
function openSettle(id) {
  if (!W) return;
  const i = DB.find("invoices", id);
  if (!i) return;
  settleId = id;
  $("sMsg").textContent = "";
  $("sTitle").textContent =
    "تسوية الفاتورة #" + i.id + " — " + patNameNo(i.patient);
  $("sItems").innerHTML =
    `<table class="grid"><thead><tr><th>البند</th><th>السعر</th><th>العدد</th><th>المجموع</th></tr></thead><tbody>${(
      i.items || []
    )
      .map(
        (l) =>
          `<tr><td>${esc(l.name)}${isRxLine(l) ? ' <span class="badge purple">' + icon("pill", 12) + " صيدلية</span>" : ""}</td><td>${money(l.price)}</td><td>${l.qty}</td><td>${money(l.sum)}</td></tr>`,
      )
      .join("")}</tbody></table>`;
  $("sSum").value = i.sum;
  $("sDisc").value = i.discount || 0;
  $("sPaid").value = i.paid || 0;
  $("sSum").dataset.ret = i.returned || 0; // قيمة المرتجعات تُخصم من المتبقي
  $("sType").value = i.type;
  $("sSt").value = i.situation;
  settleCalc();
  openModal("sModal");
}
function settleCalc() {
  $("sNet").value = Math.max(
    0,
    Number($("sSum").value) -
      (Number($("sDisc").value) || 0) -
      Number($("sSum").dataset.ret || 0) -
      (Number($("sPaid").value) || 0),
  );
}
$("sDisc").oninput = $("sPaid").oninput = settleCalc;
$("sClose").onclick = $("sCancel").onclick = () => closeModal("sModal");
$("sPayAll").onclick = () => {
  $("sPaid").value = Math.max(
    0,
    Number($("sSum").value) -
      (Number($("sDisc").value) || 0) -
      Number($("sSum").dataset.ret || 0),
  );
  settleCalc();
};
$("sOk").onclick = () => {
  if (!W) return;
  const sum = Number($("sSum").value),
    d = Number($("sDisc").value) || 0,
    p = Number($("sPaid").value) || 0;
  if (d < 0 || p < 0 || d > sum) {
    $("sMsg").textContent = "الخصم أو المدفوع غير صحيح";
    return markInvalid($("sDisc"));
  }
  const ret = Number($("sSum").dataset.ret || 0);
  const remaining = Math.max(0, sum - d - ret - p);
  // إغلاق الفاتورة لا يصح مع وجود متبقٍّ (حتى للدفع الآجل).
  if ($("sSt").value === "مغلقة" && remaining > 0) {
    $("sMsg").textContent =
      "لا يمكن إغلاق الفاتورة قبل سداد كامل المبلغ — المتبقي: " + money(remaining);
    return markInvalid($("sPaid"));
  }
  busyBtn($("sOk"), () => {
    const before = Number((DB.find("invoices", settleId) || {}).paid || 0);
    DB.update("invoices", settleId, {
      discount: d,
      paid: p,
      net: Math.max(0, sum - d - ret - p),
      type: $("sType").value,
      situation: $("sSt").value,
    });
    const inv = DB.find("invoices", settleId);
    // الفرق في المدفوع يُسجَّل في الصندوق: زيادة = سند قبض، نقص = رد تلقائي
    if (p > before) logPayment(inv, p - before, { auto: true, method: "نقد", note: "من تسوية الفاتورة" });
    else if (p < before) logRefundAdjust(inv, before - p);
    if (inv.visit && inv.situation === "مفتوحة") syncInvoice(inv.visit); // فاتورة أُعيد فتحها: تُحدَّث بما أضافه الطبيب بعد الإغلاق
    if (inv.visit) notifyPaidRx(inv.visit); // الوصفات المسدّدة تُبلَّغ للصيدلية
    closeModal("sModal");
    renderSaved();
    toast("تم حفظ التسوية", "ok");
  });
};

/* ---------- فتح فاتورة محددة (invoice.html?open=رقم_الفاتورة) من الرئيسية ---------- */
(function openFromLink() {
  const id = new URLSearchParams(location.search).get("open");
  if (!id) return;
  history.replaceState(null, "", "invoice.html");
  const inv = DB.find("invoices", id);
  if (!inv) return toast("الفاتورة غير موجودة", "err");
  onlyId = String(inv.id);
  fltr = "all";
  renderSaved();
  $("listTitle").textContent = "الفاتورة #" + inv.id;
  $("listNote").textContent = "اكتب في البحث لعرض باقي الفواتير";
  const tr = [...$("saved").querySelectorAll("tr")].find((r) => r.firstElementChild && r.firstElementChild.textContent.trim() === String(inv.id));
  if (tr) {
    tr.classList.add("new");
    tr.scrollIntoView({ block: "center" });
    setTimeout(() => tr.classList.remove("new"), 2000);
  }
})();
