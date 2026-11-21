buildLayout('invoice.html', 'تقرير الفاتورة');
const id = new URLSearchParams(location.search).get('id');
const inv = DB.find('invoices', id);
if (!inv) {
  $('sheet').innerHTML = '<p>الفاتورة غير موجودة.</p>';
} else {
  const paid = Number(inv.paid || 0), net = Number(inv.net || 0);
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', 'فاتورة خدمات', 'فاتورة رقم: ' + inv.id, inv.date) + `
    <div class="info-grid">
      <div><span>المريض: </span><b>${esc(patName(inv.patient))}</b> <span class="muted">(ملف #${esc(inv.patient)})</span></div>
      <div><span>الطبيب: </span>${esc(nameOf('doctors', inv.doctor))}</div>
      <div><span>العيادة: </span>${esc(nameOf('clinics', inv.clinic))}</div>
      <div><span>نوع الدفع: </span>${esc(inv.type)}</div>
      <div><span>السداد: </span><span class="sh-chip ${inv.situation === 'ملغية' ? 'bad' : (net <= 0 ? 'ok' : paid > 0 ? 'warn' : 'bad')}">${inv.situation === 'ملغية' ? 'ملغية' : net <= 0 ? 'مسدّدة' : paid > 0 ? 'سداد جزئي' : 'غير مسدّدة'}</span></div>
      <div><span>الحالة: </span><span class="sh-chip ${inv.situation === 'ملغية' ? 'bad' : inv.situation === 'مفتوحة' ? 'warn' : 'ok'}">${esc(inv.situation)}</span></div>
    </div>
    <table class="grid"><thead><tr><th>#</th><th>الخدمة</th><th>السعر</th><th>العدد</th><th>المجموع</th></tr></thead><tbody>
      ${inv.items.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}${l.src === 'rx' || /^دواء:/.test(l.name || '') ? ' <span class="sh-chip">صيدلية</span>' : ''}</td><td>${money(l.price)}</td><td>${l.qty}</td><td>${money(l.sum)}</td></tr>`).join('')}
    </tbody></table>
    <div class="totals">
      <div><span>المجموع</span><span>${money(inv.sum)}</span></div>
      <div><span>الخصم</span><span>${money(inv.discount)}</span></div>
      ${Number(inv.returned || 0) > 0 ? `<div><span>المرتجع</span><span>${money(inv.returned)}</span></div>` : ''}
      <div><span>المدفوع</span><span>${money(paid)}</span></div>
      <div class="final"><span>الصافي المطلوب</span><span>${money(net)}</span></div>
    </div>` + (() => {
      const ps = DB.get('payments').filter(x => String(x.invoice) === String(inv.id) && !x.void), rs = DB.get('refunds').filter(x => String(x.invoice) === String(inv.id));
      if (!ps.length && !rs.length) return '';
      return '<h4 class="sub-h">سجل الدفعات والمرتجعات</h4><table class="grid"><thead><tr><th>السند</th><th>التاريخ</th><th>النوع</th><th>الطريقة</th><th>المبلغ</th></tr></thead><tbody>' +
        ps.map(x => `<tr><td>${finNo.payment(x.id)}</td><td>${esc(x.date)}</td><td>قبض</td><td>${esc(x.method)}</td><td>${money(x.amount)}</td></tr>`).join('') +
        rs.map(x => `<tr><td>${finNo.refund(x.id)}</td><td>${esc(x.date)}</td><td>مرتجع</td><td>${esc(x.method)}</td><td>−${money(x.amount)}</td></tr>`).join('') + '</tbody></table>';
    })() + sheetFoot({ sign: '<div>المحاسب: ____________</div><div>استلمت: ____________</div>', note: 'شكراً لزيارتكم — نتمنى لكم دوام الصحة والعافية.' });
}
hydrateIcons();
