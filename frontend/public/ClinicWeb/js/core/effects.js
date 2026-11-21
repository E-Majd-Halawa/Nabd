"use strict";
/* app/effects.js – حذف مع تراجع + المؤثرات + تعبئة القوائم (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- حذف مع "تراجع" بدل confirm ---------- */
let lastUndo = null;
function deleteWithUndo(o) {
  // o: { btn, table, id, render, tbody, msg }
  const rec = DB.find(o.table, o.id);
  if (!rec) return;
  removeRow(o.btn, () => {
    DB.remove(o.table, o.id);
    o.render();
    const undo = () => {
      lastUndo = null;
      if (DB.find(o.table, o.id))
        return toast("تعذّر التراجع: الرقم استُخدم لسجل جديد", "err");
      DB.insert(o.table, rec);
      DB.set(
        o.table,
        DB.get(o.table).sort((a, b) => a.id - b.id),
      );
      if (o.view) o.view.focusId(o.id);
      o.render();
      if (o.tbody) flashRow(o.tbody, o.id);
      toast("تمت الاستعادة", "ok");
    };
    lastUndo = undo;
    toast(o.msg || "تم الحذف", "ok", {
      action: "تراجع",
      onAction: undo,
      ms: 6000,
    });
  });
}
// Ctrl+Z يتراجع عن آخر حذف (خارج حقول الإدخال)
document.addEventListener("keydown", (e) => {
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "z" &&
    lastUndo &&
    !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
  ) {
    e.preventDefault();
    lastUndo();
  }
});

/* ---------- مؤثرات مشتركة ---------- */
// تأثير الموجة (Ripple) على كل الأزرار
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest && e.target.closest(".btn");
  if (!b || b.disabled) return;
  const r = b.getBoundingClientRect(),
    d = Math.max(r.width, r.height);
  const s = document.createElement("span");
  s.className = "ripple";
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.appendChild(s);
  setTimeout(() => s.remove(), 650);
});

// حالة "جاري الحفظ" ثم علامة ✓ على زر الحفظ
function busyBtn(btn, fn) {
  if (!btn) return fn();
  btn.classList.add("busy");
  setTimeout(() => {
    btn.classList.remove("busy");
    const ok = fn();
    if (ok !== false) {
      btn.classList.add("done");
      setTimeout(() => btn.classList.remove("done"), 1000);
    }
  }, 350);
}

// تمييز الحقل الخطأ (اهتزاز + حد أحمر)
function markInvalid(el) {
  if (!el) return;
  const t = el._comboInput || el; // الـ Combobox يخفي الـ select الأصلي
  t.classList.remove("invalid");
  void t.offsetWidth;
  t.classList.add("invalid");
  t.focus();
  ["input", "change"].forEach((ev) =>
    t.addEventListener(ev, () => t.classList.remove("invalid"), { once: true }),
  );
  el.addEventListener("change", () => t.classList.remove("invalid"), {
    once: true,
  });
}

// وميض أخضر للصف الجديد داخل tbody (يبحث عن الزر الحامل لرقم السجل)
function flashRow(tbody, id) {
  const btn = tbody.querySelector(
    `[data-edit="${id}"],[data-del="${id}"],[data-ok="${id}"]`,
  );
  const tr = btn && btn.closest("tr");
  if (tr) {
    tr.classList.add("new");
    setTimeout(() => tr.classList.remove("new"), 1500);
  }
}

// انزلاق الصف للخارج ثم تنفيذ الحذف
function removeRow(btn, done) {
  const tr = btn && btn.closest("tr");
  if (!tr) return done();
  tr.classList.add("removing");
  setTimeout(done, 210);
}

// عدّاد متحرك للأرقام
function tween(from, to, ms, onUpdate) {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches)
    return onUpdate(to);
  const t0 = performance.now();
  (function step(t) {
    const p = Math.min(1, (t - t0) / ms),
      e = 1 - Math.pow(1 - p, 3);
    onUpdate(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}
const _tw = new WeakMap();
function tweenInput(el, to) {
  // يحرك قيمة input حتى الرقم الجديد
  const from = Number(el.value) || 0,
    id = (_tw.get(el) || 0) + 1;
  _tw.set(el, id);
  if (from === to) {
    el.value = to;
    return;
  }
  tween(from, to, 350, (v) => {
    if (_tw.get(el) === id) el.value = Math.round(v * 100) / 100;
  });
}

function fillSelect(sel, table, opts) {
  opts = opts || {};
  const label = opts.label || "name";
  let html = opts.placeholder
    ? `<option value="">${esc(opts.placeholder)}</option>`
    : "";
  DB.get(table)
    .filter((r) => !opts.activeOnly || r.active !== false)
    .forEach(
      (r) => (html += `<option value="${esc(r.id)}">${esc(r[label])}</option>`),
    );
  sel.innerHTML = html;
}

// الطبيب مع تخصصه: «د. أحمد — باطنية» (الاستقبال يحدد الطبيب المناسب حسب التخصص)
const specName = (d) => (d && d.specialty ? nameOf("specialties", d.specialty) : "");
const doctorLabel = (d) =>
  d ? d.name + (specName(d) ? " — " + specName(d) : "") : "";
// opts: { placeholder, activeOnly, specialty (رقم التخصص لتصفية الأطباء) }
function fillDoctors(sel, opts) {
  opts = opts || {};
  let html = opts.placeholder
    ? `<option value="">${esc(opts.placeholder)}</option>`
    : "";
  DB.get("doctors")
    .filter(
      (d) =>
        (!opts.activeOnly || d.active !== false) &&
        (!opts.specialty || String(d.specialty) === String(opts.specialty)),
    )
    .forEach(
      (d) => (html += `<option value="${esc(d.id)}">${esc(doctorLabel(d))}</option>`),
    );
  sel.innerHTML = html;
}
