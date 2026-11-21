"use strict";
/* ==========================================================
   reports.js  –  التقارير والرسوم البيانية (للمدير)
   إيرادات شهرية + أكثر الأطباء ازدحاماً + أكثر الأدوية صرفاً
   + أكثر الفحوصات + مصادر الإيراد، مع تصدير Excel (.xlsx) وPDF (طباعة).
   بلا مكتبات خارجية: الرسوم SVG/HTML، وملف xlsx يُبنى داخل الصفحة،
   فيعمل المشروع بلا إنترنت وبلا سيرفر كبقية الصفحات.
   ========================================================== */
buildLayout("reports.html", "التقارير والإحصائيات");

const EN = window.LANG === "en";
const LOC = EN ? "en-US" : "ar-EG-u-nu-latn";
const state = { period: "6", doctor: "" };
const AR_D = "٠١٢٣٤٥٦٧٨٩";
const pad2 = (n) => String(n).padStart(2, "0");
const num = (x) => Number(x) || 0;
const monthOf = (d) => String(d || "").slice(0, 7);
const mLabel = (k) =>
  new Date(k + "-15T12:00:00").toLocaleDateString(LOC, { month: "short", year: "2-digit" });

// يوم الفاتورة yyyy-mm-dd (نفس منطق invoice.js: dateKey ثم الزيارة ثم نص التاريخ)
function dayOfInvoice(i) {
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

/* ---------- الفترة ---------- */
function periodRange() {
  const now = new Date(),
    end = monthOf(today());
  const back = (n) => {
    const d = new Date(now.getFullYear(), now.getMonth() - n, 1);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
  };
  let start;
  if (state.period === "6") start = back(5);
  else if (state.period === "12") start = back(11);
  else if (state.period === "year") start = now.getFullYear() + "-01";
  else {
    const all = []
      .concat(DB.get("invoices").map(dayOfInvoice), DB.get("visits").map((v) => v.date), DB.get("purchases").map((p) => p.date))
      .filter(Boolean)
      .map(monthOf)
      .sort();
    start = all[0] && all[0] < end ? all[0] : end;
  }
  const months = [];
  let [y, m] = start.split("-").map(Number);
  while (y + "-" + pad2(m) <= end) {
    months.push(y + "-" + pad2(m));
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return { start, end, months };
}
const periodText = () =>
  ({ 6: "آخر 6 أشهر", 12: "آخر 12 شهراً", year: "هذه السنة", all: "كل الفترة" })[state.period];

/* ---------- حساب كل أرقام التقرير ---------- */
function compute() {
  const R = periodRange(),
    doc = state.doctor;
  const inRange = (d) => d && monthOf(d) >= R.start && monthOf(d) <= R.end;
  const okDoc = (r) => !doc || String(r.doctor) === doc;

  const invs = DB.get("invoices")
    .filter((i) => i.situation !== "ملغية" && okDoc(i))
    .map((i) => Object.assign({}, i, { day: dayOfInvoice(i) }))
    .filter((i) => inRange(i.day));
  const billed = (i) => Math.max(0, num(i.sum) - num(i.discount) - num(i.returned));
  const buys = (doc ? [] : DB.get("purchases")).filter((p) => p.status !== "cancelled" && inRange(p.date));
  const visits = DB.get("visits").filter((v) => okDoc(v) && inRange(v.date));
  const appts = DB.get("appointments").filter((a) => a.status !== "ملغي" && okDoc(a) && inRange(a.date));

  const byMonth = R.months.map((k) => {
    const mi = invs.filter((i) => monthOf(i.day) === k),
      mp = buys.filter((p) => monthOf(p.date) === k);
    const b = mi.reduce((s, i) => s + billed(i), 0),
      c = mi.reduce((s, i) => s + num(i.paid), 0);
    return {
      key: k,
      billed: b,
      collected: c,
      due: Math.max(0, b - c),
      buy: mp.reduce((s, p) => s + num(p.total), 0),
      buyPaid: mp.reduce((s, p) => s + num(p.paid), 0),
      visits: visits.filter((v) => monthOf(v.date) === k).length,
    };
  });

  const doctors = DB.get("doctors")
    .filter((d) => !doc || String(d.id) === doc)
    .map((d) => {
      const di = invs.filter((i) => String(i.doctor) === String(d.id));
      return {
        name: d.name,
        spec: typeof specName === "function" ? specName(d) : "",
        visits: visits.filter((v) => String(v.doctor) === String(d.id)).length,
        appts: appts.filter((a) => String(a.doctor) === String(d.id)).length,
        billed: di.reduce((s, i) => s + billed(i), 0),
      };
    })
    .sort((a, b) => b.visits - a.visits || b.appts - a.appts);

  const meds = {};
  DB.get("rx")
    .filter((r) => r.status !== RX_ST.cancel && okDoc(r) && inRange(r.date))
    .forEach((r) =>
      (r.items || []).forEach((it) => {
        const q = num(it.dispensed);
        if (!q) return;
        const k = (it.name || "") + " " + (it.strength || "");
        meds[k] = meds[k] || { name: k.trim(), qty: 0, revenue: 0 };
        meds[k].qty += q;
        meds[k].revenue += q * num(it.price);
      }),
    );
  const medList = Object.values(meds).sort((a, b) => b.qty - a.qty);

  const labs = {};
  DB.get("labreqs")
    .filter((r) => r.status !== LAB_ST.cancel && okDoc(r) && inRange(r.date))
    .forEach((r) =>
      (r.items || []).forEach((it) => {
        labs[it.name] = labs[it.name] || { name: it.name, n: 0 };
        labs[it.name].n++;
      }),
    );
  const labList = Object.values(labs).sort((a, b) => b.n - a.n);

  const src = { visit: 0, lab: 0, rx: 0, other: 0 };
  invs.forEach((i) =>
    (i.items || []).forEach((l) => {
      const s = num(l.sum),
        n = String(l.name || "");
      if (l.src === "visit" || (!l.src && /^كشف/.test(n))) src.visit += s;
      else if (l.src === "lab" || /^فحص:/.test(n)) src.lab += s;
      else if (l.src === "rx" || /^دواء:/.test(n)) src.rx += s;
      else src.other += s;
    }),
  );

  const T = (f) => byMonth.reduce((s, m) => s + m[f], 0);
  return {
    R, invs, byMonth, doctors, medList, labList, src, billed,
    kpi: {
      billed: T("billed"), collected: T("collected"), due: T("due"), buy: T("buy"), buyPaid: T("buyPaid"),
      net: T("collected") - T("buyPaid"), visits: visits.length,
      patients: new Set(visits.map((v) => String(v.patient))).size,
      avg: invs.length ? T("billed") / invs.length : 0,
    },
  };
}

/* ---------- الرسوم (SVG / HTML) ---------- */
const niceMax = (v) => {
  const p = Math.pow(10, Math.floor(Math.log10(v))),
    n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};
function groupedBars(labels, series) {
  const W = Math.max(620, labels.length * (series.length * 17 + 24) + 70),
    H = 270, pl = 58, pr = 10, pt = 14, pb = 36;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.v)));
  const gw = (W - pl - pr) / labels.length,
    bw = Math.min(20, (gw - 10) / series.length);
  let g = "";
  for (let i = 0; i <= 4; i++) {
    const y = pt + (H - pt - pb) * (1 - i / 4);
    g += `<line class="rp-grid" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/><text class="rp-ax" x="${pl - 8}" y="${y + 4}" text-anchor="end">${money(max * i / 4)}</text>`;
  }
  labels.forEach((l, gi) => {
    const x0 = pl + gi * gw + (gw - bw * series.length) / 2;
    g += `<text class="rp-ax" x="${pl + gi * gw + gw / 2}" y="${H - 12}" text-anchor="middle">${esc(l)}</text>`;
    series.forEach((s, si) => {
      const v = s.v[gi],
        h = Math.round((v / max) * (H - pt - pb));
      g += `<rect x="${x0 + si * bw}" y="${H - pb - h}" width="${bw - 2}" height="${Math.max(v ? 2 : 0, h)}" rx="3" fill="${s.color}"><title>${esc(s.name)} — ${esc(l)}: ${money(v)}</title></rect>`;
    });
  });
  return `<div class="rp-scroll" dir="ltr"><svg class="rp-chart" viewBox="0 0 ${W} ${H}" style="min-width:${W}px" role="img" aria-label="${esc(series.map((s) => s.name).join(" / "))}">${g}</svg></div>
    <div class="rp-legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>`;
}
function hbars(rows, fmt) {
  if (!rows.length) return `<div class="rp-empty">لا توجد بيانات في هذه الفترة</div>`;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="rp-hb">${rows
    .map(
      (r, i) =>
        `<div class="rp-hr"><span class="rp-rk">${i + 1}</span><div class="rp-hl"><b>${esc(r.label)}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ""}</div><div class="rp-ht"><i style="width:${(r.value / max) * 100}%"></i></div><div class="rp-hv">${(fmt || money)(r.value)}</div></div>`,
    )
    .join("")}</div>`;
}
function donut(parts) {
  const tot = parts.reduce((s, p) => s + p.value, 0);
  if (!tot) return `<div class="rp-empty">لا توجد بيانات في هذه الفترة</div>`;
  const r = 52, C = 2 * Math.PI * r;
  let acc = 0;
  const arcs = parts
    .filter((p) => p.value > 0)
    .map((p) => {
      const len = (p.value / tot) * C,
        a = `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${p.color}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 70 70)"><title>${esc(p.label)}: ${money(p.value)}</title></circle>`;
      acc += len;
      return a;
    })
    .join("");
  return `<div class="rp-donut"><svg viewBox="0 0 140 140" role="img" aria-label="مصادر الإيراد">${arcs}<text x="70" y="66" text-anchor="middle" class="rp-dv">${money(tot)}</text><text x="70" y="84" text-anchor="middle" class="rp-ds">${EN ? "total" : "الإجمالي"}</text></svg>
    <ul class="rp-dl">${parts.map((p) => `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span><b>${money(p.value)}</b><em>${tot ? Math.round((p.value / tot) * 100) : 0}%</em></li>`).join("")}</ul></div>`;
}

/* ---------- تصدير Excel: ملف .xlsx حقيقي يُبنى بلا مكتبات ---------- */
const CRC = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (u8) => {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const U = new TextEncoder();
function zipBlob(files) {
  const u16 = (n) => [n & 255, (n >> 8) & 255],
    u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  const out = [], cen = [];
  let off = 0;
  files.forEach((f) => {
    const name = U.encode(f.name), data = U.encode(f.data), crc = crc32(data), sz = data.length;
    const lh = Uint8Array.from([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(name.length), ...u16(0)]);
    out.push(lh, name, data);
    cen.push({ name, crc, sz, off });
    off += lh.length + name.length + sz;
  });
  let cdSize = 0;
  cen.forEach((c) => {
    const h = Uint8Array.from([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c.crc), ...u32(c.sz), ...u32(c.sz), ...u16(c.name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(c.off)]);
    out.push(h, c.name);
    cdSize += h.length + c.name.length;
  });
  out.push(Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(cen.length), ...u16(cen.length), ...u32(cdSize), ...u32(off), 0, 0]));
  return new Blob(out, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const xe = (s) =>
  String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (n) => {
  let s = "";
  n++;
  while (n) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};
function sheetXml(rows, widths) {
  const body = rows
    .map(
      (r, ri) =>
        `<row r="${ri + 1}">${r
          .map((v, ci) => {
            if (v === null || v === undefined || v === "") return "";
            const ref = colName(ci) + (ri + 1);
            if (typeof v === "number" && isFinite(v)) return `<c r="${ref}" s="${Number.isInteger(v) ? 3 : 2}"><v>${v}</v></c>`;
            return `<c r="${ref}" t="inlineStr" s="${ri === 0 ? 1 : 0}"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
          })
          .join("")}</row>`,
    )
    .join("");
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${EN ? "" : ' rightToLeft="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
}
function xlsxBlob(sheets) {
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
    RNS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
    H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = [
    { name: "[Content_Types].xml", data: `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `${H}<workbook ${NS} ${RNS}><sheets>${sheets.map((s, i) => `<sheet name="${xe(s.name.replace(/[\[\]:*?\/\\]/g, " ").slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: `${H}<styleSheet ${NS}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2C6FBB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
  ];
  sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.rows, s.widths) }));
  return zipBlob(files);
}
const T = (s) => (window.t ? t(s) : s);
function exportExcel(D) {
  const k = D.kpi, r2 = (n) => Math.round(n * 100) / 100;
  const sheets = [
    {
      name: T("ملخص شهري"),
      widths: [14, 16, 16, 16, 18, 18, 18, 10],
      rows: [
        [T("الشهر"), T("المفوتر"), T("المحصّل"), T("المتبقي"), T("المشتريات"), T("المدفوع للموردين"), T("صافي النقد"), T("الزيارات")],
        ...D.byMonth.map((m) => [m.key, r2(m.billed), r2(m.collected), r2(m.due), r2(m.buy), r2(m.buyPaid), r2(m.collected - m.buyPaid), m.visits]),
        [T("الإجمالي"), r2(k.billed), r2(k.collected), r2(k.due), r2(k.buy), r2(k.buyPaid), r2(k.net), k.visits],
      ],
    },
    {
      name: T("الأطباء"),
      widths: [26, 20, 10, 10, 16],
      rows: [[T("الطبيب"), T("التخصص"), T("الزيارات"), T("المواعيد"), T("المفوتر")], ...D.doctors.map((d) => [d.name, d.spec, d.visits, d.appts, r2(d.billed)])],
    },
    {
      name: T("الأدوية"),
      widths: [30, 14, 16],
      rows: [[T("الدواء"), T("الكمية المصروفة"), T("قيمة المصروف")], ...D.medList.map((m) => [m.name, m.qty, r2(m.revenue)])],
    },
    {
      name: T("الفحوصات"),
      widths: [30, 14],
      rows: [[T("الفحص"), T("عدد الطلبات")], ...D.labList.map((l) => [l.name, l.n])],
    },
    {
      name: T("مصادر الإيراد"),
      widths: [22, 16],
      rows: [[T("المصدر"), T("المبلغ")], [T("كشف"), r2(D.src.visit)], [T("فحوصات"), r2(D.src.lab)], [T("أدوية"), r2(D.src.rx)], [T("خدمات أخرى"), r2(D.src.other)]],
    },
    {
      name: T("الفواتير"),
      widths: [8, 12, 26, 24, 10, 14, 12, 12, 12],
      rows: [
        [T("رقم"), T("التاريخ"), T("المريض"), T("الطبيب"), T("الحالة"), T("المفوتر"), T("الخصم"), T("المدفوع"), T("المتبقي")],
        ...D.invs
          .slice()
          .sort((a, b) => a.day.localeCompare(b.day))
          .map((i) => [i.id, i.day, nameOf("patients", i.patient), nameOf("doctors", i.doctor), i.situation, r2(D.billed(i)), r2(num(i.discount)), r2(num(i.paid)), r2(Math.max(0, D.billed(i) - num(i.paid)))]),
      ],
    },
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(xlsxBlob(sheets));
  a.download = "clinic-report-" + today() + ".xlsx";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
  toast("تم تنزيل ملف Excel", "ok");
}

/* ---------- الرسم ---------- */
$("content").innerHTML = `
  <div class="card no-print"><div class="rp-bar">
    <div class="form-group" style="margin:0"><label>الفترة</label><select class="form-control" id="rPeriod">
      <option value="6">آخر 6 أشهر</option><option value="12">آخر 12 شهراً</option><option value="year">هذه السنة</option><option value="all">كل الفترة</option></select></div>
    <div class="form-group" style="margin:0"><label>الطبيب</label><select class="form-control" id="rDoc"></select></div>
    <div class="rp-act"><button class="btn btn-success" type="button" id="rXls">${icon("file-text")} تصدير Excel</button>
      <button class="btn btn-primary" type="button" id="rPdf">${icon("printer")} تصدير PDF</button></div>
  </div><div class="rp-hint">PDF: يفتح نافذة الطباعة — اختر «حفظ كـ PDF» كوجهة الطباعة.</div></div>
  <div id="rBody"></div>`;
$("rDoc").innerHTML =
  `<option value="">كل الأطباء</option>` +
  DB.get("doctors").map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("");
$("rPeriod").onchange = () => {
  state.period = $("rPeriod").value;
  render();
};
$("rDoc").onchange = () => {
  state.doctor = $("rDoc").value;
  render();
};

let LAST = null;
function render() {
  const D = (LAST = compute()),
    k = D.kpi;
  const hasData = DB.get("invoices").length || DB.get("visits").length;
  if (!hasData) {
    $("rBody").innerHTML = stateBlock(
      "activity",
      "لا توجد بيانات لعرض التقارير",
      "ستظهر الرسوم فور تسجيل الزيارات والفواتير. للتجربة يمكنك تحميل بيانات تجريبية.",
      `<button class="btn btn-primary" type="button" id="rSeed">تحميل بيانات تجريبية للتقارير</button>`,
    );
    hydrateIcons($("rBody"));
    $("rSeed").onclick = () => {
      if (!DB.get("patients").length) seedDemoData();
      else seedDemoReports();
      toast("تم تحميل البيانات التجريبية", "ok");
      render();
    };
    return;
  }
  const tile = (n, l, ic, cls, sub) =>
    `<div class="rp-kpi ${cls || ""}"><span class="tl-ti">${icon(ic)}</span><div><b>${n}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ""}</div></div>`;
  const docTxt = state.doctor ? nameOf("doctors", state.doctor) : T("كل الأطباء");
  const buyNote = state.doctor ? `<div class="rp-hint">المشتريات والمصروفات للعيادة ككل، فلا تظهر عند اختيار طبيب.</div>` : "";
  const series = [
    { name: T("المفوتر"), color: "var(--primary)", v: D.byMonth.map((m) => m.billed) },
    { name: T("المحصّل"), color: "var(--soft-green-tx)", v: D.byMonth.map((m) => m.collected) },
  ];
  if (!state.doctor) series.push({ name: T("المشتريات"), color: "var(--soft-orange-tx)", v: D.byMonth.map((m) => m.buy) });

  $("rBody").innerHTML = `
    <div class="rp-print">${sheetHead("نظام العيادات الطبية — التقارير", periodText() + " · " + docTxt, "تقرير الأداء", dateText(new Date().toISOString()))}</div>
    <div class="rp-kpis">
      ${tile(money(k.billed), "إجمالي المفوتر", "receipt", "k-blue", k.avg ? "متوسط الفاتورة " + money(Math.round(k.avg)) : "")}
      ${tile(money(k.collected), "المحصّل", "check", "k-green")}
      ${tile(money(k.due), "المتبقي على المرضى", "alert", k.due ? "k-orange" : "")}
      ${state.doctor ? "" : tile(money(k.buy), "المشتريات", "package", "k-orange", "مدفوع " + money(k.buyPaid))}
      ${state.doctor ? "" : tile(money(k.net), "صافي النقد (محصّل − مدفوع للموردين)", "activity", k.net < 0 ? "k-red" : "k-green")}
      ${tile(k.visits, "زيارات", "stethoscope", "k-blue", k.patients + " " + T("مريض"))}
    </div>${buyNote}
    <div class="card"><h3>الإيرادات الشهرية</h3>${groupedBars(D.byMonth.map((m) => mLabel(m.key)), series)}</div>
    <div class="rp-two">
      <div class="card"><h3>أكثر الأطباء ازدحاماً <span class="rp-u">(عدد الزيارات)</span></h3>${hbars(D.doctors.map((d) => ({ label: d.name, sub: [d.spec, d.appts + " " + T("موعد"), T("مفوتر") + " " + money(d.billed)].filter(Boolean).join(" · "), value: d.visits })), (v) => v)}</div>
      <div class="card"><h3>مصادر الإيراد</h3>${donut([
        { label: T("كشف"), value: D.src.visit, color: "var(--primary)" },
        { label: T("فحوصات"), value: D.src.lab, color: "var(--soft-orange-tx)" },
        { label: T("أدوية"), value: D.src.rx, color: "var(--soft-green-tx)" },
        { label: T("خدمات أخرى"), value: D.src.other, color: "#8b5cf6" },
      ])}</div>
    </div>
    <div class="rp-two">
      <div class="card"><h3>أكثر الأدوية صرفاً <span class="rp-u">(الكمية المصروفة)</span></h3>${hbars(D.medList.slice(0, 8).map((m) => ({ label: m.name, sub: T("قيمة") + " " + money(m.revenue), value: m.qty })), (v) => v)}</div>
      <div class="card"><h3>أكثر الفحوصات طلباً</h3>${hbars(D.labList.slice(0, 8).map((l) => ({ label: l.name, value: l.n })), (v) => v)}</div>
    </div>`;
  hydrateIcons($("rBody"));
}
$("rXls").onclick = () => LAST && exportExcel(LAST);
$("rPdf").onclick = () => window.print();
$("rPeriod").value = state.period;
render();
addEventListener("storage", render);
