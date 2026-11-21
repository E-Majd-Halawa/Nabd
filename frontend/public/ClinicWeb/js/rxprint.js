buildLayout('rxprint.html', 'وصفة طبية');
const r = DB.find('rx', new URLSearchParams(location.search).get('id'));
const own = ownDoctor();
const back = can('rx') ? 'rx.html' : 'myday.html';
$('content').innerHTML = `<div class="actions no-print" style="margin:0 0 14px"><button class="btn btn-primary" id="pBtn">${icon('printer')} طباعة</button><a class="btn btn-gray" href="${back}">رجوع</a></div><div class="invoice-sheet" id="sheet"></div>`;
$('pBtn').onclick = () => window.print();
const pay = r && isRxOpen(r) ? rxPayment(r) : { ok: true };       // وصفة صُرفت سابقاً تُطبع دائماً
if (!r || r.status === RX_ST.cancel || (own != null && String(r.doctor) !== own)) $('sheet').innerHTML = '<p>الوصفة غير موجودة أو غير متاحة لك.</p>';
else if (!pay.ok) {
  $('pBtn').disabled = true;
  $('sheet').innerHTML = `<div class="alert-box danger">${icon('lock')}<div><strong>لا يمكن طباعة الوصفة أو تسليمها للمريض قبل سداد الفاتورة في الاستقبال</strong><br>${esc(pay.text)}</div></div>`;
}
else {
  const p = DB.find('patients', r.patient) || {};
  const f = k => fieldAllowed('patient', k);
  const sent = r.status !== RX_ST.new;
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', 'وصفة طبية', 'وصفة رقم: ' + r.id, dateText(r.created) + ' ' + timeText(r.created)) + `
    <div class="info-grid">
      <div><span>المريض: </span><b>${f('name') ? esc(p.name) : '#' + p.id}</b></div>
      ${f('birth') && p.birth ? `<div><span>العمر: </span>${esc(ageText(p.birth))}</div>` : ''}${f('gender') && p.gender ? `<div><span>الجنس: </span>${esc(p.gender)}</div>` : ''}
      <div><span>الطبيب: </span>${esc(nameOf('doctors', r.doctor))}</div>
      <div><span>الحالة: </span><span class="sh-chip ${r.status === RX_ST.done ? 'ok' : 'warn'}">${esc(r.status)}</span></div>
    </div>
    ${f('allergies') && p.allergies ? `<div class="sh-alert">${icon('alert')} <b>حساسية مسجّلة:</b> ${esc(p.allergies)}</div>` : ''}
    <div class="rx-barcode">${code39Svg('RX' + r.id, 40)}<span>RX${esc(r.id)}</span></div>
    <div class="rx-mark">℞</div>
    <table class="grid"><thead><tr><th>#</th><th>الدواء</th><th>الجرعة</th><th>المدة</th><th>الكمية</th>${sent ? '<th>المصروف</th>' : ''}<th>ملاحظات</th></tr></thead><tbody>
      ${r.items.map((i, n) => `<tr><td>${n + 1}</td><td><b>${esc(i.name)}</b> ${esc(i.strength || '')}<div class="sh-sub">${esc(i.form || '')}</div>${i.substituteFor ? `<div class="sh-sub">بديل عن ${esc(i.substituteFor.name)} ${esc(i.substituteFor.strength || '')} (نفس المادة الفعّالة)</div>` : ''}</td><td>${i.units} × ${esc(i.freq)}</td><td>${i.days} يوم</td><td>${i.qty}</td>${sent ? `<td>${i.dispensed || 0}</td>` : ''}<td>${esc(i.note || '')}</td></tr>`).join('')}
    </tbody></table>` + sheetFoot({ sign: `<div>توقيع الطبيب: ____________</div><div>${r.dispensedBy ? 'صرفها: <b>' + esc(r.dispensedBy) + '</b>' : 'ختم الصيدلية: ____________'}</div>`, note: 'تُصرف الأدوية حسب التعليمات المذكورة. لا تُعاد الوصفة بعد صرفها كاملة.' });
}
hydrateIcons();
