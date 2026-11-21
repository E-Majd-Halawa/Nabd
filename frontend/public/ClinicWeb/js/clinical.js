"use strict";
/* Phase B–E: doctor, pharmacy, laboratory and privacy-friendly workflows. */
const C = {
  page: location.pathname.split("/").pop(),
  user: currentUser(),
  patients: () => scopedPatients(),
  doctors: () => DB.get("doctors"),
  patientName: (id) => nameOf("patients", id),
  doctorName: (id) => nameOf("doctors", id),
  status(s) {
    const m = {
      جديد: "blue",
      "قيد الكشف": "orange",
      مكتمل: "green",
      "بانتظار الصرف": "orange",
      مصروف: "green",
      "بانتظار النتيجة": "orange",
      مكتمل: "green",
      ملغي: "red",
    };
    return `<span class="badge ${m[s] || "blue"}">${esc(s)}</span>`;
  },
  patientSelect(id, includeBlank = true) {
    return `<select class="form-control" id="${id}">${includeBlank ? '<option value="">-- اختر المريض --</option>' : ""}${this.patients()
      .map((p) => `<option value="${p.id}">${esc(p.name)}</option>`)
      .join("")}</select>`;
  },
  docSelect(id) {
    return `<select class="form-control" id="${id}"><option value="">-- اختر الطبيب --</option>${this.doctors()
      .map((d) => `<option value="${d.id}">${esc(d.name)}</option>`)
      .join("")}</select>`;
  },
  notify(text) {
    DB.insert("notifications", {
      id: DB.nextId("notifications"),
      text,
      date: nowText(),
      read: false,
      role: this.user.role,
    });
    toast(text, "ok");
  },
  invoice(patient, doctor, items) {
    const existing = DB.get("invoices").find(
      (i) =>
        i.patient == patient &&
        i.doctor == doctor &&
        i.dateKey === today() &&
        i.auto,
    );
    const add = items.reduce(
      (s, x) => s + Number(x.price || 0) * Number(x.qty || 1),
      0,
    );
    if (existing) {
      existing.items = (existing.items || []).concat(items);
      existing.sum += add;
      existing.net = existing.sum - existing.discount - existing.paid;
      DB.update("invoices", existing.id, existing);
      return existing;
    }
    return DB.insert("invoices", {
      id: DB.nextId("invoices"),
      date: nowText(),
      dateKey: today(),
      user: this.user.id,
      type: "نقد",
      situation: "مفتوحة",
      patient: Number(patient),
      doctor: Number(doctor || 0),
      clinic: 0,
      sum: add,
      discount: 0,
      paid: 0,
      net: add,
      items,
      auto: true,
    });
  },
};
function page(title, body) {
  buildLayout(C.page, title);
  $("content").innerHTML = body;
  hydrateIcons();
}
function doctorId() {
  return ownDoctor() || "";
}
function myAppointments() {
  return scopedAppointments()
    .filter((a) => a.date === today() && !apptInactive(a.status))
    .sort((a, b) => a.time.localeCompare(b.time));
}
function initMyday() {
  page(
    "يومي",
    `<div class="toolbar"><div><strong>${today()}</strong><div class="muted">طابور الكشف اليومي — البيانات الحساسة تظهر حسب الدور فقط</div></div><button class="btn btn-primary" id="refresh">تحديث</button></div><div class="stats" id="dayStats"></div><div class="card table-wrap"><table class="grid"><thead><tr><th>الوقت</th><th>المريض</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody id="dayRows"></tbody></table></div><div class="card" id="encCard" hidden></div>`,
  );
  const render = () => {
    const a = myAppointments();
    $("dayStats").innerHTML = [
      ["clipboard", "إجمالي اليوم", a.length],
      ["clock", "بانتظار الكشف", a.filter((x) => x.status === "محجوز").length],
      ["check", "مكتمل", a.filter((x) => x.status === "تم الحضور").length],
    ]
      .map(
        (x) =>
          `<div class="stat"><div class="ic">${icon(x[0])}</div><div class="n">${x[2]}</div><div class="l">${x[1]}</div></div>`,
      )
      .join("");
    $("dayRows").innerHTML = a.length
      ? a
          .map(
            (x) =>
              `<tr><td>${esc(x.time)}</td><td>${esc(C.patientName(x.patient))}</td><td>${C.status(x.status)}</td><td><button class="btn btn-primary btn-sm" data-start="${x.id}">فتح الكشف</button></td></tr>`,
          )
          .join("")
      : emptyRow(
          4,
          "clipboard",
          "لا توجد مواعيد اليوم",
          "ستظهر مواعيد الطبيب هنا بعد حجزها",
          "",
          "",
        );
  };
  $("dayRows").onclick = (e) => {
    const id = e.target.closest("[data-start]")?.dataset.start;
    if (!id) return;
    const a = DB.find("appointments", id);
    $("encCard").hidden = false;
    $("encCard").innerHTML =
      `<h3>كشف المريض: ${esc(C.patientName(a.patient))}</h3><div class="form-grid"><div class="form-group"><label>الشكوى الرئيسية</label><textarea class="form-control" id="complaint"></textarea></div><div class="form-group"><label>التشخيص</label><textarea class="form-control" id="diagnosis"></textarea></div><div class="form-group"><label>العلامات الحيوية</label><input class="form-control" id="vitals" placeholder="ضغط، حرارة، وزن"></div><div class="form-group"><label>ملاحظات</label><textarea class="form-control" id="notes"></textarea></div></div><div class="actions"><button class="btn btn-success" id="saveEnc">حفظ الكشف وتجميع الفاتورة</button><button class="btn btn-gray" id="rxFrom">إضافة وصفة</button><button class="btn btn-gray" id="labFrom">طلب فحص</button></div>`;
    $("saveEnc").onclick = () => {
      DB.insert("encounters", {
        id: DB.nextId("encounters"),
        appointmentId: a.id,
        patient: a.patient,
        doctor: a.doctor,
        date: today(),
        complaint: $("complaint").value,
        diagnosis: $("diagnosis").value,
        vitals: $("vitals").value,
        notes: $("notes").value,
        status: "مكتمل",
      });
      DB.update("appointments", a.id, { status: "تم الحضور" });
      C.invoice(a.patient, a.doctor, [
        { name: "كشف طبي", price: 50, qty: 1, sum: 50 },
      ]);
      C.notify("تم حفظ الكشف وتجميع بند الكشف في الفاتورة");
      $("encCard").hidden = true;
      render();
    };
    $("rxFrom").onclick = () =>
      (location.href = "rx.html?patient=" + a.patient);
    $("labFrom").onclick = () =>
      (location.href = "lab.html?patient=" + a.patient);
  };
  $("refresh").onclick = render;
  render();
}
function initRx() {
  const isPh = C.user.role === "pharmacist";
  page(
    isPh ? "طابور الوصفات والصرف" : "الوصفات الطبية",
    `<div class="toolbar"><div><strong>${isPh ? "طابور الصرف" : "وصفة جديدة"}</strong><div class="muted">${isPh ? "الوصفات الجاهزة للصرف وتنبيه المخزون والحساسية" : "أنشئ وصفة مرتبطة بكشف المريض"}</div></div><button class="btn btn-primary" id="newRx">${icon("plus")} وصفة جديدة</button></div><div class="card" id="rxForm" hidden></div><div class="card table-wrap"><table class="grid"><thead><tr><th>التاريخ</th><th>المريض</th><th>الطبيب</th><th>الأدوية</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody id="rxRows"></tbody></table></div>`,
  );
  const render = () => {
    let rows = DB.get("prescriptions").filter((r) =>
      isPh
        ? r.status !== "مصروف"
        : !doctorId() || String(r.doctor) === String(doctorId()),
    );
    $("rxRows").innerHTML = rows.length
      ? rows
          .map(
            (r) =>
              `<tr><td>${esc(r.date)}</td><td>${esc(C.patientName(r.patient))}</td><td>${esc(C.doctorName(r.doctor))}</td><td>${r.items.map((x) => esc(x.name)).join("، ")}</td><td>${C.status(r.status)}</td><td>${isPh && r.status !== "مصروف" ? `<button class="btn btn-success btn-sm" data-disp="${r.id}">صرف</button>` : "—"}</td></tr>`,
          )
          .join("")
      : emptyRow(6, "pill", "لا توجد وصفات", "ستظهر الوصفات هنا", "", "");
  };
  $("newRx").onclick = () => {
    $("rxForm").hidden = false;
    $("rxForm").innerHTML =
      `<h3>وصفة جديدة</h3><div class="form-grid"><div class="form-group"><label>المريض</label>${C.patientSelect("rxPatient")}</div><div class="form-group"><label>الدواء</label><input class="form-control" id="rxMed" placeholder="اسم الدواء"></div><div class="form-group"><label>الجرعة والتكرار</label><input class="form-control" id="rxDose" placeholder="500mg — مرتان يومياً"></div><div class="form-group"><label>المدة</label><input class="form-control" id="rxDur" placeholder="5 أيام"></div></div><div class="actions"><button class="btn btn-success" id="saveRx">حفظ الوصفة</button></div>`;
    const q = new URLSearchParams(location.search).get("patient");
    if (q) $("rxPatient").value = q;
    $("saveRx").onclick = () => {
      if (!$("rxPatient").value || !$("rxMed").value)
        return toast("أكمل بيانات الوصفة", "err");
      DB.insert("prescriptions", {
        id: DB.nextId("prescriptions"),
        patient: Number($("rxPatient").value),
        doctor: Number(doctorId() || 0),
        date: nowText(),
        items: [
          {
            name: $("rxMed").value,
            dose: $("rxDose").value,
            duration: $("rxDur").value,
          },
        ],
        status: "بانتظار الصرف",
      });
      C.notify("تم إرسال الوصفة إلى طابور الصرف");
      $("rxForm").hidden = true;
      render();
    };
  };
  $("rxRows").onclick = (e) => {
    const id = e.target.closest("[data-disp]")?.dataset.disp;
    if (id) {
      DB.update("prescriptions", id, {
        status: "مصروف",
        dispensedAt: nowText(),
      });
      C.notify("تم صرف الوصفة");
      render();
    }
  };
  render();
}
function initLab() {
  const isLab = C.user.role === "lab";
  page(
    isLab ? "طابور المختبر" : "طلبات الفحص",
    `<div class="toolbar"><div><strong>${isLab ? "طابور الفحوصات والنتائج" : "طلب فحص جديد"}</strong><div class="muted">${isLab ? "أدخل النتيجة ثم اطبع التقرير" : "أرسل الطلب للمختبر مع الحفاظ على خصوصية الحقول"}</div></div><button class="btn btn-primary" id="newLab">${icon("plus")} طلب فحص</button></div><div class="card" id="labForm" hidden></div><div class="card table-wrap"><table class="grid"><thead><tr><th>التاريخ</th><th>المريض</th><th>الفحوصات</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody id="labRows"></tbody></table></div>`,
  );
  const render = () => {
    let rows = DB.get("labOrders").filter(
      (r) => isLab || !doctorId() || String(r.doctor) === String(doctorId()),
    );
    $("labRows").innerHTML = rows.length
      ? rows
          .map(
            (r) =>
              `<tr><td>${esc(r.date)}</td><td>${esc(C.patientName(r.patient))}</td><td>${r.tests.map((x) => esc(x.name)).join("، ")}</td><td>${C.status(r.status)}</td><td>${isLab && r.status !== "مكتمل" ? `<button class="btn btn-success btn-sm" data-result="${r.id}">إدخال النتيجة</button>` : `<button class="btn btn-primary btn-sm" data-print="${r.id}">طباعة</button>`}</td></tr>`,
          )
          .join("")
      : emptyRow(
          5,
          "flask",
          "لا توجد طلبات فحص",
          "ستظهر طلبات الطبيب هنا",
          "",
          "",
        );
  };
  $("newLab").onclick = () => {
    $("labForm").hidden = false;
    $("labForm").innerHTML =
      `<h3>طلب فحص</h3><div class="form-grid"><div class="form-group"><label>المريض</label>${C.patientSelect("labPatient")}</div><div class="form-group"><label>اسم الفحص</label><input class="form-control" id="labTest" placeholder="مثال: تحليل دم شامل"></div><div class="form-group"><label>الأولوية</label><select class="form-control" id="labPriority"><option>عادية</option><option>عاجلة</option></select></div></div><div class="actions"><button class="btn btn-success" id="saveLab">إرسال للمختبر</button></div>`;
    const q = new URLSearchParams(location.search).get("patient");
    if (q) $("labPatient").value = q;
    $("saveLab").onclick = () => {
      if (!$("labPatient").value || !$("labTest").value)
        return toast("أكمل بيانات الطلب", "err");
      DB.insert("labOrders", {
        id: DB.nextId("labOrders"),
        patient: Number($("labPatient").value),
        doctor: Number(doctorId() || 0),
        date: nowText(),
        tests: [{ name: $("labTest").value }],
        priority: $("labPriority").value,
        status: "بانتظار النتيجة",
      });
      C.notify("تم إرسال طلب الفحص إلى طابور المختبر");
      $("labForm").hidden = true;
      render();
    };
  };
  $("labRows").onclick = (e) => {
    const r = e.target.closest("[data-result]")?.dataset.result;
    if (r) {
      const o = DB.find("labOrders", r);
      const result = prompt("أدخل النتيجة المختصرة (لن تُعرض إلا للمصرح لهم):");
      if (result !== null) {
        o.tests = o.tests.map((t) => Object.assign(t, { result }));
        o.status = "مكتمل";
        DB.update("labOrders", r, o);
        C.notify("تم حفظ نتيجة الفحص");
        render();
      }
    }
    const p = e.target.closest("[data-print]")?.dataset.print;
    if (p) {
      const o = DB.find("labOrders", p);
      const w = window.open("", "_blank");
      w.document.write(
        `<html dir="rtl"><body><h2>تقرير فحص مخبري</h2><p>المريض: ${esc(C.patientName(o.patient))}</p><p>التاريخ: ${esc(o.date)}</p><hr>${o.tests.map((t) => `<p>${esc(t.name)}: ${esc(t.result || "—")}</p>`).join("")}<script>print()<\/script></body></html>`,
      );
      w.document.close();
    }
  };
  render();
}
function initInventory() {
  page(
    "المخزون الدوائي",
    `<div class="toolbar"><div><strong>المخزون الدوائي</strong><div class="muted">تنبيه الكميات المنخفضة وقرب انتهاء الصلاحية</div></div><button class="btn btn-primary" id="addMed">${icon("plus")} إضافة دواء</button></div><div class="card table-wrap"><table class="grid"><thead><tr><th>الدواء</th><th>الكمية</th><th>الحد الأدنى</th><th>الانتهاء</th><th>الحالة</th></tr></thead><tbody id="medRows"></tbody></table></div>`,
  );
  const render = () => {
    const a = DB.get("medicines");
    $("medRows").innerHTML = a.length
      ? a
          .map(
            (m) =>
              `<tr><td>${esc(m.name)}</td><td>${m.stock}</td><td>${m.min}</td><td>${esc(m.expiry || "—")}</td><td>${m.stock <= m.min ? '<span class="badge red">منخفض</span>' : '<span class="badge green">متوفر</span>'}</td></tr>`,
          )
          .join("")
      : emptyRow(5, "package", "المخزون فارغ", "أضف أول دواء", "", "");
  };
  $("addMed").onclick = () => {
    const n = prompt("اسم الدواء:");
    if (!n) return;
    const s = Number(prompt("الكمية الحالية:", "0")),
      min = Number(prompt("الحد الأدنى:", "5"));
    DB.insert("medicines", {
      id: DB.nextId("medicines"),
      name: n,
      stock: s,
      min,
      expiry: "",
    });
    render();
  };
  render();
}
function initCatalog() {
  page(
    "كتالوج الفحوصات",
    `<div class="toolbar"><div><strong>كتالوج الفحوصات</strong><div class="muted">الأسماء والأسعار والمدى الطبيعي</div></div><button class="btn btn-primary" id="addTest">${icon("plus")} إضافة فحص</button></div><div class="card table-wrap"><table class="grid"><thead><tr><th>الفحص</th><th>السعر</th><th>المدى الطبيعي</th></tr></thead><tbody id="testRows"></tbody></table></div>`,
  );
  const render = () => {
    const a = DB.get("labTests");
    $("testRows").innerHTML = a.length
      ? a
          .map(
            (t) =>
              `<tr><td>${esc(t.name)}</td><td>${money(t.price)}</td><td>${esc(t.normal || "—")}</td></tr>`,
          )
          .join("")
      : emptyRow(
          3,
          "list",
          "لا يوجد كتالوج بعد",
          "أضف الفحوصات المعتمدة",
          "",
          "",
        );
  };
  $("addTest").onclick = () => {
    const n = prompt("اسم الفحص:");
    if (!n) return;
    DB.insert("labTests", {
      id: DB.nextId("labTests"),
      name: n,
      price: Number(prompt("السعر:", "0")),
      normal: prompt("المدى الطبيعي:", "") || "",
    });
    render();
  };
  render();
}
function init() {
  if (C.page === "myday.html") initMyday();
  else if (C.page === "rx.html") initRx();
  else if (C.page === "lab.html") initLab();
  else if (C.page === "medicines.html") initInventory();
  else if (C.page === "labtests.html") initCatalog();
}
init();
