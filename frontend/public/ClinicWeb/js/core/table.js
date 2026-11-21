"use strict";
/* app/table.js – ترتيب الجداول + ترقيم الصفحات (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- ترتيب الجداول + ترقيم الصفحات ---------- */
// o: { table, keys:[مفتاح|null لكل عمود], get:{مفتاح:دالة}, onChange, size, sizes }
function tableView(o) {
  const sizes = o.sizes || [10, 25, 50];
  const st = { key: null, dir: 1, page: 1, size: o.size || sizes[0] };
  const _sk = "clinic_tv_" + location.pathname + "_" + (o.table.id || ""); // حفظ الترتيب والصفحة عند الرجوع
  try {
    const sv = JSON.parse(sessionStorage.getItem(_sk) || "null");
    if (sv && (!sv.size || sizes.includes(sv.size))) Object.assign(st, sv);
  } catch (e) {}
  let focus = null;
  const host = o.table.closest(".card") || o.table.parentNode;
  const pager = document.createElement("div");
  pager.className = "pager";
  pager.hidden = true;
  host.appendChild(pager);
  const ths = () => o.table.querySelectorAll("thead th");

  ths().forEach((th, i) => {
    const k = o.keys[i];
    if (!k) return;
    th.classList.add("sortable");
    th.tabIndex = 0;
    const go = () => {
      if (st.key !== k) {
        st.key = k;
        st.dir = 1;
      } else if (st.dir === 1) st.dir = -1;
      else {
        st.key = null;
        st.dir = 1;
      }
      st.page = 1;
      o.onChange();
    };
    th.onclick = go;
    th.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go();
      }
    };
  });
  function paintHead() {
    ths().forEach((th, i) => {
      const k = o.keys[i];
      if (!k) return;
      const on = st.key === k;
      th.dataset.dir = on ? (st.dir === 1 ? "asc" : "desc") : "";
      th.setAttribute(
        "aria-sort",
        on ? (st.dir === 1 ? "ascending" : "descending") : "none",
      );
    });
  }
  const cmp = (a, b) => {
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (typeof a === "boolean" || typeof b === "boolean")
      return (a ? 1 : 0) - (b ? 1 : 0);
    return String(a == null ? "" : a).localeCompare(
      String(b == null ? "" : b),
      "ar",
      { numeric: true },
    );
  };
  function drawPager(total, pages, from) {
    if (total <= sizes[0]) {
      pager.hidden = true;
      pager.innerHTML = "";
      return;
    }
    pager.hidden = false;
    const to = Math.min(total, from + st.size),
      nums = [];
    for (let p = 1; p <= pages; p++) {
      if (p === 1 || p === pages || Math.abs(p - st.page) <= 1) nums.push(p);
      else if (nums[nums.length - 1] !== "…") nums.push("…");
    }
    pager.innerHTML = `<div class="pg-info">عرض ${from + 1}–${to} من ${total}</div>
       <div class="pg-btns">
         <button type="button" class="pg-b" data-p="${st.page - 1}" ${st.page === 1 ? "disabled" : ""} aria-label="السابق">${icon("chevron-right")}</button>
         ${nums
           .map((n) =>
             n === "…"
               ? '<span class="pg-gap">…</span>'
               : `<button type="button" class="pg-b${n === st.page ? " on" : ""}" data-p="${n}"${n === st.page ? ' aria-current="page"' : ""}>${n}</button>`,
           )
           .join("")}
         <button type="button" class="pg-b" data-p="${st.page + 1}" ${st.page === pages ? "disabled" : ""} aria-label="التالي">${icon("chevron-left")}</button>
       </div>
       <label class="pg-size">الصفوف <select class="form-control">${sizes.map((s) => `<option${s === st.size ? " selected" : ""}>${s}</option>`).join("")}</select></label>`;
  }
  pager.onclick = (e) => {
    const b = e.target.closest("[data-p]");
    if (!b || b.disabled) return;
    st.page = Number(b.dataset.p);
    o.onChange();
  };
  pager.onchange = (e) => {
    if (e.target.tagName === "SELECT") {
      st.size = Number(e.target.value);
      st.page = 1;
      o.onChange();
    }
  };

  return {
    st,
    resetPage() {
      st.page = 1;
    },
    focusId(id) {
      focus = id;
    }, // الانتقال لصفحة السجل في العرض التالي
    process(rows) {
      const r = rows.slice();
      if (st.key) {
        const g = (o.get && o.get[st.key]) || ((x) => x[st.key]);
        r.sort((a, b) => st.dir * cmp(g(a), g(b)));
      }
      if (focus != null) {
        const i = r.findIndex((x) => String(x.id) === String(focus));
        if (i >= 0) st.page = Math.floor(i / st.size) + 1;
        focus = null;
      }
      const pages = Math.max(1, Math.ceil(r.length / st.size));
      st.page = Math.min(Math.max(1, st.page), pages);
      const from = (st.page - 1) * st.size;
      paintHead();
      drawPager(r.length, pages, from);
      try {
        sessionStorage.setItem(
          _sk,
          JSON.stringify({
            key: st.key,
            dir: st.dir,
            page: st.page,
            size: st.size,
          }),
        );
      } catch (e) {}
      return r.slice(from, from + st.size);
    },
  };
}
