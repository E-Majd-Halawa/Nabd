"use strict";
/* ==========================================================
   finance.js — الدفعات وسندات القبض + المرتجعات + المصاريف + إغلاق الصندوق
   (يُحمَّل بعد flow.js وقبل صفحة الاستخدام)

   الجداول (localStorage):
     payments   سند قبض   { id, invoice, patient, amount, method, note, auto, void, closeId, date, dateKey, user, userName }
     refunds    مرتجع     { id, invoice, patient, amount(المردود فعلاً), value(قيمة البنود المرتجعة), lines, method, reason, auto, closeId ... }
     expenses   مصروف     { id, category, desc, amount, method, void, closeId ... }
     cashcloses إغلاق     { id, opening, cashIn, cashRefunds, cashExpenses, expected, counted, diff, deposit, carry, note, ... }

   القواعد:
     - الفاتورة تبقى المرجع: paid يزيد بالدفعة وينقص بالمرتجع، و returned = قيمة البنود المرتجعة،
       والمتبقي = المجموع − الخصم − المرتجع − المدفوع (invRemaining في flow.js).
     - السجل لا يُحذف: الدفعة والمصروف يُلغيان (void) قبل الإغلاق فقط. المرتجع لا يُلغى (يُعالج بدفعة جديدة).
     - الصندوق = حركات «نقد» فقط. البطاقة والتحويل تُعرض منفصلة ولا تدخل في عدّ الدرج.
     - closeId فارغ = الفترة المفتوحة. الإغلاق يقفل كل حركاتها ولا يمكن تعديلها بعده.
   ========================================================== */

const PAY_METHODS = ["نقد", "بطاقة", "تحويل"];
const EXP_CATS = [
  "إيجار",
  "رواتب",
  "كهرباء وماء",
  "اتصالات وإنترنت",
  "صيانة",
  "مستلزمات مكتبية",
  "نظافة وضيافة",
  "مواصلات",
  "أخرى",
];

const finNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
const finNo = {
  payment: (id) => "ق-" + String(id).padStart(4, "0"),
  refund: (id) => "م-" + String(id).padStart(4, "0"),
  expense: (id) => "ص-" + String(id).padStart(4, "0"),
  close: (id) => "إ-" + String(id).padStart(4, "0"),
};
function finStamp() {
  const u = me();
  return {
    date: nowText(),
    dateKey: today(),
    user: u.id,
    userName: u.fullName || u.name,
    closeId: null,
  };
}

/* ---------- الفاتورة ---------- */
function finSaveInvoice(id, patch) {
  const i = Object.assign({}, DB.find("invoices", id), patch);
  patch.net = invRemaining(i);
  DB.update("invoices", id, patch);
  return DB.find("invoices", id);
}
// فواتير يمكن الدفع عليها (غير ملغية وعليها متبقٍّ)
const finPayable = () =>
  DB.get("invoices")
    .filter((i) => i.situation !== "ملغية" && invRemaining(i) > 0)
    .reverse();

/* ---------- سندات القبض ---------- */
// تسجيل السند فقط (الفاتورة حُدِّثت أصلاً: عند الحفظ/التسوية)
function logPayment(inv, amount, o) {
  o = o || {};
  return DB.insert(
    "payments",
    Object.assign(
      {
        invoice: inv.id,
        patient: inv.patient,
        amount: finNum(amount),
        method: o.method || "نقد",
        note: o.note || "",
        auto: !!o.auto,
      },
      finStamp(),
    ),
  );
}
// دفعة جديدة: تحدّث الفاتورة وتُنشئ السند. تعيد {ok,msg,rec}
function addPayment(invId, amount, o) {
  const inv = DB.find("invoices", invId);
  amount = finNum(amount);
  if (!inv) return { ok: false, msg: "اختر الفاتورة" };
  if (inv.situation === "ملغية") return { ok: false, msg: "الفاتورة ملغية" };
  if (!(amount > 0)) return { ok: false, msg: "أدخل مبلغاً أكبر من صفر" };
  const rem = invRemaining(inv);
  if (amount > rem)
    return { ok: false, msg: "المبلغ أكبر من المتبقي على الفاتورة (" + money(rem) + ")" };
  o = o || {};
  if (!PAY_METHODS.includes(o.method)) return { ok: false, msg: "اختر طريقة الدفع" };
  const upd = finSaveInvoice(inv.id, { paid: finNum(Number(inv.paid || 0) + amount) });
  const rec = logPayment(upd, amount, o);
  if (upd.payAsk && invRemaining(upd) <= 0) DB.update("invoices", upd.id, { payAsk: null }); // انتهى طلب التحصيل
  if (upd.visit) notifyPaidRx(upd.visit); // الوصفة المسدّدة تصبح جاهزة للصرف
  return { ok: true, rec, inv: upd };
}
function voidPayment(id, reason) {
  const p = DB.find("payments", id);
  if (!p || p.void || p.closeId) return { ok: false, msg: "لا يمكن إلغاء هذا السند" };
  const inv = DB.find("invoices", p.invoice);
  if (inv)
    finSaveInvoice(inv.id, {
      paid: finNum(Math.max(0, Number(inv.paid || 0) - Number(p.amount))),
    });
  DB.update("payments", id, { void: true, voidReason: reason || "", voidBy: me().id, voidAt: nowText() });
  return { ok: true };
}

/* ---------- المرتجعات ---------- */
// ما سبق إرجاعه من بند (المفتاح: الاسم + السعر لأن بنود الفاتورة التلقائية تُعاد بناؤها)
const finLineKey = (l) => l.name + "|" + Number(l.price);
function finReturnedQty(inv, l) {
  return (inv.returns || [])
    .filter((r) => r.key === finLineKey(l))
    .reduce((s, r) => s + Number(r.qty), 0);
}
// الفائض المدفوع بعد خصم قيمة المرتجع الجديد: هو أقصى مبلغ يُرَدّ نقداً
function finOverpaid(inv, extraReturn) {
  const due =
    Number(inv.sum || 0) -
    Number(inv.discount || 0) -
    Number(inv.returned || 0) -
    Number(extraReturn || 0);
  return Math.max(0, finNum(Number(inv.paid || 0) - Math.max(0, due)));
}
// lines: [{key,name,price,qty}]  cash: المبلغ المردود فعلاً
function addRefund(invId, o) {
  const inv = DB.find("invoices", invId);
  if (!inv) return { ok: false, msg: "اختر الفاتورة" };
  if (inv.situation === "ملغية") return { ok: false, msg: "الفاتورة ملغية" };
  const lines = (o.lines || []).filter((l) => Number(l.qty) > 0);
  const value = finNum(lines.reduce((s, l) => s + Number(l.price) * Number(l.qty), 0));
  const cash = finNum(o.cash);
  if (!(value > 0) && !(cash > 0)) return { ok: false, msg: "اختر بنداً للإرجاع أو أدخل مبلغاً مردوداً" };
  if (cash < 0) return { ok: false, msg: "المبلغ المردود غير صحيح" };
  for (const l of lines) {
    const it = (inv.items || []).find((x) => finLineKey(x) === l.key);
    if (!it || Number(l.qty) > Number(it.qty) - finReturnedQty(inv, it))
      return { ok: false, msg: "كمية المرتجع أكبر من المتاح للبند «" + l.name + "»" };
  }
  const max = finOverpaid(inv, value);
  if (cash > max)
    return {
      ok: false,
      msg: "أقصى مبلغ يُردّ على هذه الفاتورة " + money(max) + " (المدفوع بعد المرتجع)",
    };
  if (!PAY_METHODS.includes(o.method)) return { ok: false, msg: "اختر طريقة الرد" };
  if (!String(o.reason || "").trim()) return { ok: false, msg: "اكتب سبب المرتجع" };
  const returns = (inv.returns || []).concat(
    lines.map((l) => ({ key: l.key, name: l.name, qty: Number(l.qty), value: finNum(Number(l.price) * Number(l.qty)) })),
  );
  const upd = finSaveInvoice(inv.id, {
    returned: finNum(Number(inv.returned || 0) + value),
    paid: finNum(Number(inv.paid || 0) - cash),
    returns,
  });
  const rec = DB.insert(
    "refunds",
    Object.assign(
      {
        invoice: inv.id,
        patient: inv.patient,
        amount: cash,
        value,
        lines: lines.map((l) => ({ name: l.name, qty: Number(l.qty), price: Number(l.price) })),
        method: o.method,
        reason: String(o.reason).trim(),
        auto: !!o.auto,
      },
      finStamp(),
    ),
  );
  return { ok: true, rec, inv: upd };
}
// استرداد تلقائي عند خفض «المدفوع» في تسوية الفاتورة (يبقي الصندوق صادقاً)
function logRefundAdjust(inv, amount) {
  return DB.insert(
    "refunds",
    Object.assign(
      {
        invoice: inv.id,
        patient: inv.patient,
        amount: finNum(amount),
        value: 0,
        lines: [],
        method: "نقد",
        reason: "تعديل المدفوع في تسوية الفاتورة",
        auto: true,
      },
      finStamp(),
    ),
  );
}

/* ---------- المصاريف ---------- */
function addExpense(o) {
  const amount = finNum(o.amount);
  if (!EXP_CATS.includes(o.category)) return { ok: false, msg: "اختر بند المصروف" };
  if (!(amount > 0)) return { ok: false, msg: "أدخل مبلغاً أكبر من صفر" };
  if (!PAY_METHODS.includes(o.method)) return { ok: false, msg: "اختر طريقة الدفع" };
  if (!String(o.desc || "").trim()) return { ok: false, msg: "اكتب وصف المصروف" };
  const rec = DB.insert(
    "expenses",
    Object.assign(
      { category: o.category, desc: String(o.desc).trim(), amount, method: o.method, ref: o.ref || "" },
      finStamp(),
    ),
  );
  return { ok: true, rec };
}
function voidExpense(id, reason) {
  const e = DB.find("expenses", id);
  if (!e || e.void || e.closeId) return { ok: false, msg: "لا يمكن إلغاء هذا المصروف" };
  DB.update("expenses", id, { void: true, voidReason: reason || "", voidBy: me().id, voidAt: nowText() });
  return { ok: true };
}

/* ---------- الصندوق ---------- */
const finLive = (r) => !r.void;
const finSum = (a) => finNum(a.reduce((s, r) => s + Number(r.amount || 0), 0));
function finOpenItems() {
  const open = (t) => DB.get(t).filter((r) => !r.closeId && finLive(r));
  return { payments: open("payments"), refunds: open("refunds"), expenses: open("expenses") };
}
const finLastClose = () => DB.get("cashcloses").slice(-1)[0] || null;
// ملخص فترة (عناصر مفتوحة أو عناصر إغلاق سابق)
function finTotals(items, opening) {
  const by = (a, m) => finSum(a.filter((r) => r.method === m));
  const T = {
    opening: finNum(opening),
    cashIn: by(items.payments, "نقد"),
    cashRefunds: by(items.refunds, "نقد"),
    cashExpenses: by(items.expenses, "نقد"),
    other: {},
    nIn: items.payments.length,
    nRef: items.refunds.length,
    nExp: items.expenses.length,
  };
  T.expected = finNum(T.opening + T.cashIn - T.cashRefunds - T.cashExpenses);
  PAY_METHODS.filter((m) => m !== "نقد").forEach((m) => {
    T.other[m] = {
      in: by(items.payments, m),
      refunds: by(items.refunds, m),
      expenses: by(items.expenses, m),
    };
  });
  T.collected = finSum(items.payments);
  T.refunded = finSum(items.refunds);
  T.spent = finSum(items.expenses);
  T.net = finNum(T.collected - T.refunded - T.spent); // صافي كل الطرق
  return T;
}
// o: { opening, counted, deposit, note }
function closeCash(o) {
  const items = finOpenItems();
  const n = items.payments.length + items.refunds.length + items.expenses.length;
  const counted = finNum(o.counted),
    deposit = finNum(o.deposit),
    opening = finNum(o.opening);
  const T = finTotals(items, opening);
  if (opening < 0 || o.counted === "" || o.counted == null || !(counted >= 0))
    return { ok: false, msg: "أدخل المبلغ المعدود في الدرج" };
  if (deposit < 0 || deposit > counted) return { ok: false, msg: "المبلغ المورَّد/المسحوب أكبر من المعدود" };
  if (!n && opening === counted && !deposit) return { ok: false, msg: "لا توجد حركات في الفترة المفتوحة" };
  const diff = finNum(counted - T.expected);
  if (diff !== 0 && !String(o.note || "").trim())
    return { ok: false, msg: "يوجد فرق " + money(diff) + " — اكتب سببه في الملاحظة" };
  const all = items.payments.concat(items.refunds, items.expenses);
  const first = all.map((r) => r.dateKey).sort()[0] || today();
  const rec = DB.insert(
    "cashcloses",
    Object.assign({}, T, {
      counted,
      diff,
      deposit,
      carry: finNum(counted - deposit),
      note: String(o.note || "").trim(),
      from: first,
      to: today(),
      date: nowText(),
      dateKey: today(),
      user: me().id,
      userName: me().fullName || me().name,
    }),
  );
  const mark = (t, a) => a.forEach((r) => DB.update(t, r.id, { closeId: rec.id }));
  mark("payments", items.payments);
  mark("refunds", items.refunds);
  mark("expenses", items.expenses);
  return { ok: true, rec };
}

/* ---------- عرض الحالة ---------- */
function finState(r) {
  if (r.void) return '<span class="badge gray">ملغى</span>';
  if (r.closeId) return `<span class="badge blue">مُغلق ${finNo.close(r.closeId)}</span>`;
  return '<span class="badge green">مفتوح</span>';
}
