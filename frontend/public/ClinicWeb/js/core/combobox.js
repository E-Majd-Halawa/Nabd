"use strict";
/* app/combobox.js – Combobox + خيارات المريض (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- Combobox: قائمة قابلة للكتابة والبحث فوق <select> ---------- */
// opts: { refill: دالة تعيد تعبئة الـ select من قاعدة البيانات عند الفتح }
let _cbN = 0;
function combobox(sel, opts) {
  opts = opts || {};
  if (sel._combo) return sel._combo;
  const uid = "cb" + ++_cbN;
  const wrap = document.createElement("div");
  wrap.className = "combo";
  const input = document.createElement("input");
  input.className = "form-control";
  input.type = "text";
  input.autocomplete = "off";
  input.id = uid;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", uid + "_l");
  const lbl =
    sel.closest(".form-group") &&
    sel.closest(".form-group").querySelector("label");
  if (lbl) {
    lbl.setAttribute("for", uid);
  }
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "combo-clear";
  clear.setAttribute("aria-label", "مسح الاختيار");
  clear.innerHTML = icon("x", 14);
  const caret = document.createElement("span");
  caret.className = "combo-caret";
  caret.innerHTML = icon("chevron-down");
  const list = document.createElement("ul");
  list.className = "combo-list";
  list.id = uid + "_l";
  list.setAttribute("role", "listbox");
  sel.style.display = "none";
  sel.after(wrap);
  wrap.append(input, clear, caret, list);

  // الـ value البرمجي (sel.value = ...) يحدّث النص الظاهر أيضاً
  const nat = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    "value",
  );
  Object.defineProperty(sel, "value", {
    get() {
      return nat.get.call(this);
    },
    set(v) {
      nat.set.call(this, v);
      sync();
    },
    configurable: true,
  });

  let isOpen = false,
    act = -1,
    filtered = [];
  const hasPh = () => [...sel.options].some((o) => o.value === "");
  const curLabel = () => {
    const o = sel.options[sel.selectedIndex];
    return o && o.value !== "" ? o.textContent : "";
  };
  const items = () =>
    [...sel.options]
      .filter((o) => o.value !== "")
      .map((o) => ({ value: o.value, label: o.textContent }));
  function sync() {
    input.value = curLabel();
    const ph = [...sel.options].find((o) => o.value === "");
    input.placeholder = ph
      ? ph.textContent
      : opts.placeholder || "اكتب للبحث...";
    wrap.classList.toggle("has-val", !!input.value && hasPh());
    sel.dispatchEvent(new Event("combosync"));   // لمن يريد الاستماع لتغيير القيمة برمجياً (شارات المريض)
  }
  function paint() {
    [...list.children].forEach((li, k) => {
      li.classList.toggle("act", k === act);
      if (k === act) {
        li.scrollIntoView({ block: "nearest" });
        input.setAttribute("aria-activedescendant", li.id);
      }
    });
  }
  function render(q) {
    const nq = norm(q).trim();
    filtered = items().filter((i) => !nq || norm(i.label).includes(nq));
    list.innerHTML = filtered.length
      ? filtered
          .map(
            (i, k) =>
              `<li role="option" id="${uid}_${k}" data-v="${esc(i.value)}" aria-selected="${String(i.value) === String(sel.value)}" class="${String(i.value) === String(sel.value) ? "sel" : ""}">${highlight(i.label, q)}</li>`,
          )
          .join("")
      : '<li class="combo-empty" role="presentation">لا توجد نتائج مطابقة</li>';
    act = filtered.length
      ? Math.max(
          0,
          filtered.findIndex((i) => String(i.value) === String(sel.value)),
        )
      : -1;
    if (nq) act = filtered.length ? 0 : -1;
    paint();
  }
  function show(q) {
    if (!isOpen) {
      if (opts.refill) {
        const v = sel.value;
        opts.refill();
        sel.value = v;
      } // يحدّث الخيارات (مثلاً مريض أُضيف للتو)
      isOpen = true;
      wrap.classList.add("open");
      input.setAttribute("aria-expanded", "true");
    }
    render(q);
  }
  function hide() {
    isOpen = false;
    wrap.classList.remove("open");
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    sync();
  }
  function pick(v) {
    sel.value = v;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    hide();
  }

  input.addEventListener("focus", () => {
    input.select();
    show("");
  });
  input.addEventListener("click", () => {
    if (!isOpen) show("");
  });
  input.addEventListener("input", () => show(input.value));
  input.addEventListener("blur", hide);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) show("");
      else if (filtered.length) {
        act = (act + 1) % filtered.length;
        paint();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) show("");
      else if (filtered.length) {
        act = (act - 1 + filtered.length) % filtered.length;
        paint();
      }
    } else if (e.key === "Enter") {
      if (isOpen) {
        e.preventDefault();
        if (act >= 0 && filtered[act]) pick(filtered[act].value);
      }
    } else if (e.key === "Escape") {
      if (isOpen) {
        e.stopPropagation();
        hide();
      }
    } else if (e.key === "Tab") hide();
  });
  list.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const li = e.target.closest("li[data-v]");
    if (li) pick(li.dataset.v);
  });
  list.addEventListener("mousemove", (e) => {
    const li = e.target.closest("li[data-v]");
    if (li) {
      act = [...list.children].indexOf(li);
      paint();
    }
  });
  clear.addEventListener("mousedown", (e) => {
    e.preventDefault();
    pick("");
    input.focus();
  });

  sync();
  sel._comboInput = input;
  return (sel._combo = { input, sync });
}
// خيارات المريض: الاسم — الجوال (للتمييز بين المتشابهين)
function fillPatients(sel, placeholder) {
  let html = placeholder ? `<option value="">${esc(placeholder)}</option>` : "";
  DB.get("patients").forEach(
    (p) =>
      (html += `<option value="${esc(p.id)}">${esc(p.name)}${p.mobile ? " — " + esc(p.mobile) : ""}</option>`),
  );
  sel.innerHTML = html;
}
