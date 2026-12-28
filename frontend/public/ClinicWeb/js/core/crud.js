"use strict";
/* app/crud.js – صفحة CRUD العامة (جزء من app.js الأصلي، يُحمَّل بالترتيب) */
/* ---------- صفحة CRUD عامة (عيادات، أطباء، خدمات ...) ---------- */
// خيارات إضافية للحقول/الإعدادات:
//   field.showIf {key,value} إظهار الحقل بشرط   |  field.render(v,row) عرض مخصص في الجدول  |  field.valueType:'string' لقوائم قيمها نصية
//   cfg.validate(obj,editingId) → {msg,key}|null  |  cfg.canDelete(rec) → نص السبب|falsy
//   field.type:'textarea' نص متعدد الأسطر (full:true يمتد على عرض النموذج)  |  field.type:'image' صورة تُصغَّر في المتصفح وتُحفظ data:image/jpeg
//   field.defaultOff: checkbox جديد يبدأ غير معلَّم (الافتراضي معلَّم)
//   field.newOnly: حقل يظهر عند الإضافة فقط  |  cfg.afterSave(id,obj,isNew)
//   cfg.rowActions(rec) → HTML أزرار إضافية  |  cfg.onAction(act,id)
function initCrud(cfg) {
  const root = $("content");
  // cfg.writePerm: صلاحية التعديل. من لا يملكها يرى الجدول فقط (بدون إضافة/تعديل/حذف/إجراءات)
  const CW = !cfg.writePerm || can(cfg.writePerm);
  root.innerHTML = `
    <div class="toolbar">
      ${CW ? `<button class="btn btn-primary" id="addBtn">${icon("plus")} إضافة ${esc(cfg.single)}</button>` : ""}
      <input class="form-control search" id="q" placeholder="بحث...">
    </div>
    <div class="card table-wrap"><table class="grid"><thead></thead><tbody></tbody></table></div>
    <div class="modal" id="modal"><div class="modal-box">
      <div class="modal-head"><h3 id="mTitle"></h3><button class="x" type="button" id="mClose" aria-label="إغلاق">${icon("x", 18)}</button></div>
      <form id="form"><div class="form-grid" id="fields"></div>
        <div class="msg err" id="formMsg"></div>
        <div class="modal-foot">
          <button class="btn btn-success" type="submit">حفظ البيانات</button>
          <button class="btn btn-danger" type="button" id="mCancel">إغلاق</button>
        </div>
      </form></div></div>`;

  let editingId = null;
  const fields = cfg.fields;

  // اختيارات الحقول من نوع select
  const optionsOf = (f) =>
    f.options || DB.get(f.from).map((r) => ({ value: r.id, label: r.name }));

  $("fields").innerHTML = fields
    .map((f) => {
      let input;
      if (f.type === "checkbox")
        input = `<input type="checkbox" id="f_${f.key}"> `;
      else if (f.type === "select")
        input = `<select class="form-control" id="f_${f.key}"><option value="">-- اختر --</option>${optionsOf(
          f,
        )
          .map(
            (o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`,
          )
          .join("")}</select>`;
      else if (f.type === "textarea")
        input = `<textarea class="form-control" dir="auto" id="f_${f.key}" rows="${f.rows || 4}" maxlength="${f.max || 1200}" placeholder="${esc(f.hint || f.label)}"></textarea>`;
      else if (f.type === "image")
        input = `<input type="hidden" id="f_${f.key}">
          <div class="img-field"><div class="img-thumb" id="p_${f.key}"></div>
            <div class="img-btns"><label class="btn btn-primary btn-sm" for="i_${f.key}">${icon("plus", 14)} اختيار صورة</label>
              <button class="btn btn-danger btn-sm" type="button" id="d_${f.key}">إزالة</button>
              <input type="file" id="i_${f.key}" accept="image/*" hidden>
              <small class="img-hint">${esc(f.hint || "تُصغَّر تلقائياً إلى 400×400")}</small></div></div>`;
      else
        input = `<input class="form-control" id="f_${f.key}" type="${f.type || "text"}" placeholder="${esc(f.label)}">`;
      return `<div class="form-group${f.full || f.type === "textarea" || f.type === "image" ? " fg-full" : ""}" id="g_${f.key}"><label for="${f.type === "image" ? "i_" : "f_"}${f.key}">${esc(f.label)}</label>${input}</div>`;
    })
    .join("");
  // ---- حقول الصورة: اختيار ملف ← قصّ مربع وتصغير 400px ← JPEG مضغوط (data URL) لحقل مخفي ----
  const IMG_PX = 400, IMG_MAX_IN = 12 * 1024 * 1024;
  const paintImg = (f) => {
    const v = $("f_" + f.key).value, box = $("p_" + f.key);
    box.innerHTML = v ? `<img src="${esc(v)}" alt="">` : `<span>${icon("user", 28)}</span>`;
    $("d_" + f.key).hidden = !v;
  };
  const shrinkImage = (file) => new Promise((ok, no) => {
    if (!/^image\//.test(file.type)) return no(new Error("الملف المختار ليس صورة"));
    if (file.size > IMG_MAX_IN) return no(new Error("الصورة كبيرة جداً (الحد 12MB)"));
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const side = Math.min(im.width, im.height), c = document.createElement("canvas");
      c.width = c.height = Math.min(IMG_PX, side);
      // قصّ مربع من المنتصف مع ميل للأعلى (الوجه عادة في النصف العلوي)
      const sx = (im.width - side) / 2, sy = Math.max(0, (im.height - side) * 0.25);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, sx, sy, side, side, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.82));
    };
    im.onerror = () => { URL.revokeObjectURL(url); no(new Error("تعذّر قراءة الصورة")); };
    im.src = url;
  });
  fields.filter((f) => f.type === "image").forEach((f) => {
    $("i_" + f.key).onchange = async (e) => {
      const file = e.target.files[0]; e.target.value = "";
      if (!file) return;
      try { $("f_" + f.key).value = await shrinkImage(file); $("formMsg").textContent = ""; paintImg(f); }
      catch (err) { $("formMsg").textContent = err.message; }
    };
    $("d_" + f.key).onclick = () => { $("f_" + f.key).value = ""; paintImg(f); };
  });
  const applyShowIf = () =>
    fields.forEach((f) => {
      if (f.showIf)
        $("g_" + f.key).hidden =
          $("f_" + f.showIf.key).value !== f.showIf.value;
    });
  fields.forEach((f) => {
    if (f.showIf)
      $("f_" + f.showIf.key).addEventListener("change", applyShowIf);
  });

  // رأس الجدول يُبنى مرة واحدة ليبقى قابلاً للترتيب
  const cols = fields.filter((f) => f.table !== false);
  document.querySelector("thead").innerHTML =
    `<tr><th>الرقم</th>${cols.map((f) => `<th>${esc(f.label)}</th>`).join("")}${CW ? "<th>إجراءات</th>" : ""}</tr>`;
  const getter = (f) => (r) => {
    const v = r[f.key];
    if (f.type === "checkbox" || f.type === "image") return !!v;
    if (f.type === "number") return Number(v || 0);
    if (f.type === "select") {
      const o = optionsOf(f).find((o) => String(o.value) === String(v));
      return o ? o.label : "";
    }
    return v == null ? "" : String(v);
  };
  const tv = tableView({
    table: document.querySelector("table.grid"),
    onChange: () => render(),
    keys: ["id", ...cols.map((f) => f.key), ...(CW ? [null] : [])],
    get: Object.assign(
      { id: (r) => Number(r.id) },
      ...cols.map((f) => ({ [f.key]: getter(f) })),
    ),
  });
  $("q").oninput = () => {
    tv.resetPage();
    render();
  };
  if (CW) $("addBtn").onclick = () => openForm(null);
  $("mClose").onclick = $("mCancel").onclick = () => closeModal("modal");

  function cellValue(f, row) {
    const v = row[f.key];
    if (f.render) return f.render(v, row);
    if (f.type === "image")
      return v ? `<img class="img-cell" src="${esc(v)}" alt="">` : '<span class="muted">—</span>';
    if (f.type === "textarea") return `<span class="cell-clip" title="${esc(v)}">${esc(String(v || "").slice(0, 60))}${String(v || "").length > 60 ? "…" : ""}</span>`;
    if (f.type === "checkbox")
      return v
        ? '<span class="badge green">مفعلة</span>'
        : '<span class="badge red">غير مفعلة</span>';
    if (f.type === "select") {
      const o = optionsOf(f).find((o) => String(o.value) === String(v));
      return esc(o ? o.label : "");
    }
    return esc(v);
  }

  function render() {
    const q = $("q").value.trim().toLowerCase();
    const all = DB.get(cfg.table).filter(
      (r) =>
        !q ||
        fields.some(
          (f) =>
            f.type !== "password" && f.type !== "image" &&
            norm(r[f.key] == null ? "" : r[f.key]).includes(norm(q)),
        ),
    );
    const rows = tv.process(all);
    document.querySelector("tbody").innerHTML = rows.length
      ? rows
          .map(
            (r) =>
              `<tr><td>${esc(r.id)}</td>${cols.map((f) => `<td>${cellValue(f, r)}</td>`).join("")}
       ${CW ? `<td>${cfg.rowActions ? cfg.rowActions(r) : ""}<button class="btn btn-warn btn-sm" data-edit="${r.id}">تعديل</button>
           <button class="btn btn-danger btn-sm" data-del="${r.id}">حذف</button></td>` : ""}</tr>`,
          )
          .join("")
      : emptyRow(
          cols.length + (CW ? 2 : 1),
          cfg.icon || "building",
          q ? "لا نتائج مطابقة" : "لا توجد بيانات بعد",
          q ? "جرّب كلمة بحث أخرى" : "",
          q || !CW ? "" : "إضافة " + cfg.single,
          "addBtn",
        );
  }

  document.querySelector("tbody").onclick = (e) => {
    if (!CW) return;
    const b = e.target.closest("button");
    if (!b) return;
    const ed = b.dataset.edit,
      del = b.dataset.del;
    if (b.dataset.act && cfg.onAction)
      return cfg.onAction(b.dataset.act, b.dataset.id);
    if (ed) openForm(ed);
    if (del) {
      const why = cfg.canDelete && cfg.canDelete(DB.find(cfg.table, del));
      if (why) return toast(why, "err");
      deleteWithUndo({
        btn: b,
        table: cfg.table,
        id: del,
        render,
        view: tv,
        tbody: document.querySelector("tbody"),
      });
    }
  };

  function openForm(id, preset) {
    if (!CW) return;
    editingId = id;
    $("mTitle").textContent = id
      ? "تعديل " + cfg.single
      : cfg.newTitle || cfg.single + " جديدة";
    $("formMsg").textContent = "";
    const rec = id ? DB.find(cfg.table, id) : preset || {};
    fields.forEach((f) => {
      const el = $("f_" + f.key);
      if (f.type === "checkbox")
        el.checked = id || rec[f.key] !== undefined ? !!rec[f.key] : !f.defaultOff;
      else el.value = rec[f.key] == null ? "" : rec[f.key];
    });
    applyShowIf();
    fields.filter((f) => f.type === "image").forEach(paintImg);
    // field.newOnly: يظهر عند الإضافة فقط (مثل الكمية الافتتاحية: لاحقاً تُدار من الدفعات)
    fields.forEach((f) => {
      if (f.newOnly) $("g_" + f.key).hidden = !!id;
    });
    openModal("modal");
  }

  $("form").onsubmit = (e) => {
    e.preventDefault();
    if (!CW) return;
    const obj = {};
    for (const f of fields) {
      const el = $("f_" + f.key);
      if (f.newOnly && editingId) continue;
      if (f.showIf && $("g_" + f.key).hidden) {
        obj[f.key] = "";
        continue;
      } // حقل مخفي بالشرط
      let v =
        f.type === "checkbox"
          ? el.checked
          : f.type === "password"
            ? el.value
            : el.value.trim();
      if (f.required && !(editingId && f.optionalOnEdit) && v === "") {
        $("formMsg").textContent = "أدخل " + f.label;
        markInvalid(el);
        return;
      }
      if (f.type === "number") v = Number(v || 0);
      if (f.type === "select" && v !== "" && f.valueType !== "string")
        v = Number(v);
      obj[f.key] = v;
    }
    if (cfg.validate) {
      const bad = cfg.validate(obj, editingId);
      if (bad) {
        $("formMsg").textContent = bad.msg;
        markInvalid($("f_" + bad.key));
        return;
      }
    }
    busyBtn(e.submitter, () => {
      let id = editingId;
      if (editingId) DB.update(cfg.table, editingId, obj);
      else id = DB.insert(cfg.table, obj).id;
      if (cfg.afterSave) cfg.afterSave(id, obj, !editingId);
      tv.focusId(id);
      closeModal("modal");
      render();
      flashRow(document.querySelector("tbody"), id);
      toast("تم الحفظ", "ok");
    });
  };

  hydrateIcons(root);
  render();
  return { openForm, render };
}

hydrateIcons(); // الأيقونات الثابتة في ملفات HTML
