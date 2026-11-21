buildLayout("labprint.html", "تقرير نتائج المختبر");
const r = DB.find("labreqs", new URLSearchParams(location.search).get("id"));
const own = ownDoctor();
const back = can("lab") ? "lab.html" : "myday.html";
$("content").innerHTML =
  `<div class="actions no-print" style="margin:0 0 14px"><button class="btn btn-primary" id="pBtn">${icon("printer")} طباعة</button><a class="btn btn-gray" href="${back}">رجوع</a></div><div class="invoice-sheet" id="sheet"></div>`;
$("pBtn").onclick = () => window.print();
if (!r || (own != null && String(r.doctor) !== own))
  $("sheet").innerHTML = "<p>التقرير غير موجود أو غير متاح لك.</p>";
else if (r.status !== LAB_ST.done)
  $("sheet").innerHTML = "<p>نتائج هذا الطلب لم تُعتمد بعد.</p>";
else {
  const p = DB.find("patients", r.patient) || {};
  const f = (k) => fieldAllowed("patient", k);
  $("sheet").innerHTML =
    sheetHead(
      "نظام العيادات الطبية — المختبر",
      "تقرير نتائج فحوصات",
      "طلب رقم: " + r.id,
      dateText(r.doneAt),
    ) +
    `
    <div class="info-grid">
      <div><span>المريض: </span><b>${f("name") ? esc(p.name) : "#" + p.id}</b></div>
      ${f("birth") && p.birth ? `<div><span>العمر: </span>${esc(ageText(p.birth))}</div>` : ""}${f("gender") && p.gender ? `<div><span>الجنس: </span>${esc(p.gender)}</div>` : ""}
      <div><span>الطبيب الطالب: </span>${esc(nameOf("doctors", r.doctor))}</div>
      <div><span>تاريخ الطلب: </span>${esc(r.date)}</div>${r.priority === "مستعجل" ? '<div><span>الأولوية: </span><span class="sh-chip bad">مستعجل</span></div>' : ""}
    </div>
    <table class="grid"><thead><tr><th>الفحص</th><th>النتيجة</th><th>الوحدة</th><th>المدى الطبيعي</th><th>التقييم</th></tr></thead><tbody>
      ${r.items.map((i) => `<tr class="${i.flag === "H" || i.flag === "L" ? "abn" : ""}"><td>${esc(i.name)}</td><td><b>${esc(i.result)}</b></td><td>${esc(i.unit)}</td><td>${esc(rangeText(i))}</td><td>${flagHtml(i.flag)}</td></tr>`).join("")}
    </tbody></table>` +
    sheetFoot({
      sign: `<div>اعتمد بواسطة: <b>${esc(r.doneBy || "")}</b></div><div>التوقيع: ____________</div>`,
      note: "النتائج تُفسَّر من قبل الطبيب المعالج مع الحالة السريرية. القيم المظلّلة خارج المدى الطبيعي.",
    });
}
hydrateIcons();
