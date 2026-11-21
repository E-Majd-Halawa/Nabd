buildLayout('purchases.html', 'أمر شراء');
const id = new URLSearchParams(location.search).get('id');
const p = DB.find('purchases', id);
if (!p) {
  $('sheet').innerHTML = '<p>أمر الشراء غير موجود.</p>';
} else {
  const S = { ordered: ['بانتظار الاستلام', 'warn'], received: ['مستلم', 'ok'], cancelled: ['ملغي', 'bad'] }[p.status] || ['', 'warn'];
  const total = Number(p.total || 0), paid = Number(p.paid || 0);
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', 'أمر شراء', 'رقم: ' + p.id, p.date) + `
    <div class="info-grid">
      <div><span>المورّد: </span><b>${esc(nameOf('suppliers', p.supplier))}</b></div>
      <div><span>هاتف المورّد: </span>${esc(nameOf('suppliers', p.supplier, 'phone'))}</div>
      <div><span>فاتورة المورّد: </span>${esc(p.invoiceNo || '—')}</div>
      <div><span>أدخلها: </span>${esc(p.user || '')}</div>
      <div><span>الحالة: </span><span class="sh-chip ${S[1]}">${S[0]}</span></div>
    </div>
    <table class="grid"><thead><tr><th>#</th><th>المستلزم</th><th>الوحدة</th><th>الكمية</th><th>سعر الوحدة</th><th>المجموع</th></tr></thead><tbody>
      ${(p.lines || []).map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td>${esc(nameOf('supplies', l.item, 'unit'))}</td><td>${l.qty}</td><td>${money(l.cost)}</td><td>${money(l.sum)}</td></tr>`).join('')}
    </tbody></table>
    <div class="totals">
      <div><span>الإجمالي</span><span>${money(total)}</span></div>
      <div><span>المدفوع</span><span>${money(paid)}</span></div>
      <div class="final"><span>المتبقي للمورّد</span><span>${money(p.status === 'cancelled' ? 0 : Math.max(0, total - paid))}</span></div>
    </div>` + sheetFoot({ sign: '<div>أعدّه: ____________</div><div>اعتمده: ____________</div>', note: p.note || '' });
}
hydrateIcons();
