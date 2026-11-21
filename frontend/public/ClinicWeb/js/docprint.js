buildLayout('docprint.html', 'شهادة / تقرير / تحويل');
const d = DB.find('docs', new URLSearchParams(location.search).get('id'));
const own = ownDoctor();
const back = d && can('visit') ? 'visit.html?id=' + d.visit + '#doc' : (can('visit') ? 'myday.html' : 'dashboard.html');
$('content').innerHTML = `<div class="actions no-print" style="margin:0 0 14px"><button class="btn btn-primary" id="pBtn">${icon('printer')} طباعة</button><a class="btn btn-gray" href="${back}">رجوع</a></div><div class="invoice-sheet" id="sheet"></div>`;
$('pBtn').onclick = () => window.print();
if (!d || !DOC_TYPES[d.type] || d.status === DOC_ST.cancel || (own != null && String(d.doctor) !== own)) {
  $('pBtn').disabled = true;
  $('sheet').innerHTML = '<p>المستند غير موجود أو غير متاح لك.</p>';
} else {
  const p = DB.find('patients', d.patient) || {}, v = DB.find('visits', d.visit), doc = DB.find('doctors', d.doctor) || {};
  const f = k => fieldAllowed('patient', k);
  const T = DOC_TYPES[d.type];
  const dView = Object.assign({}, d);
  if (!fieldAllowed('visit', 'diagnosis')) dView.dx = '';                    // لا يُطبع التشخيص لمن لا يحق له رؤيته
  const spec = nameOf('specialties', doc.specialty);
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', T.title, T.label + ' رقم: ' + d.id, dateText(d.created) + ' ' + timeText(d.created)) + `
    <div class="info-grid">
      <div><span>المريض: </span><b>${f('name') ? esc(p.name) : '#' + p.id}</b></div>
      ${f('birth') && p.birth ? `<div><span>العمر: </span>${esc(ageText(p.birth))}</div>` : ''}${f('gender') && p.gender ? `<div><span>الجنس: </span>${esc(p.gender)}</div>` : ''}
      <div><span>الطبيب: </span>${esc(doc.name || nameOf('doctors', d.doctor))}${spec ? ` <span class="sh-sub">(${esc(spec)})</span>` : ''}</div>
      <div><span>تاريخ الزيارة: </span>${esc(v && v.date ? dayShort(v.date) : dayShort(d.date))}</div>
    </div>
    ${d.type === 'referral' && f('allergies') && p.allergies ? `<div class="sh-alert">${icon('alert')} <b>حساسية مسجّلة:</b> ${esc(p.allergies)}</div>` : ''}
    <div class="dc-wrap">${docBody(dView, p, v)}</div>` +
    sheetFoot({
      sign: `<div>توقيع الطبيب: ____________</div><div>ختم العيادة: ____________</div>`,
      note: d.type === 'referral'
        ? 'هذا التحويل صادر بناءً على الفحص السريري ويخصّ المريض المذكور فقط.'
        : 'لا يُعتدّ بهذا المستند دون توقيع الطبيب وختم العيادة.'
    });
}
hydrateIcons();
