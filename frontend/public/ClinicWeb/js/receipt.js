buildLayout('cashier.html', 'سند');
const Pq = new URLSearchParams(location.search), type = Pq.get('type'), id = Pq.get('id');
const TABLE = { payment: 'payments', refund: 'refunds', expense: 'expenses', close: 'cashcloses' }[type];
const rec = TABLE && DB.find(TABLE, id);
const kvp = (k, v) => `<div><span>${k}: </span><b>${v}</b></div>`;
const voidTag = r => r.void ? '<span class="sh-chip bad">ملغى</span>' : r.closeId ? '<span class="sh-chip">مُغلق ' + finNo.close(r.closeId) + '</span>' : '<span class="sh-chip ok">مفتوح</span>';
const SIGN = '<div>المحاسب: ____________</div><div>المستلم: ____________</div>';

if (!rec) {
  $('sheet').innerHTML = '<p>السند غير موجود.</p>';
} else if (type === 'payment') {
  const inv = DB.find('invoices', rec.invoice) || {};
  document.title = 'سند قبض ' + finNo.payment(rec.id);
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', 'سند قبض', 'رقم: ' + finNo.payment(rec.id), rec.date) + `
    <div class="info-grid">
      ${kvp('استلمنا من', esc(patNameNo(rec.patient)))}
      ${kvp('عن فاتورة رقم', '#' + rec.invoice)}
      ${kvp('طريقة الدفع', esc(rec.method))}
      ${kvp('الحالة', voidTag(rec))}
      ${kvp('المحصّل', esc(rec.userName || ''))}
      ${rec.note ? kvp('ملاحظة', esc(rec.note)) : ''}
    </div>
    <div class="totals">
      <div class="final"><span>المبلغ المقبوض</span><span>${money(rec.amount)}</span></div>
      <div><span>مجموع الفاتورة</span><span>${money(inv.sum)}</span></div>
      <div><span>المتبقي الآن</span><span>${money(inv.id ? invRemaining(inv) : 0)}</span></div>
    </div>` + sheetFoot({ sign: SIGN, note: rec.void ? 'سند ملغى: ' + esc(rec.voidReason || '') : 'سند قبض صادر عن العيادة.' });
} else if (type === 'refund') {
  document.title = 'سند مرتجع ' + finNo.refund(rec.id);
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', 'سند مرتجع / رد مبلغ', 'رقم: ' + finNo.refund(rec.id), rec.date) + `
    <div class="info-grid">
      ${kvp('المريض', esc(patNameNo(rec.patient)))}
      ${kvp('عن فاتورة رقم', '#' + rec.invoice)}
      ${kvp('طريقة الرد', esc(rec.method))}
      ${kvp('الحالة', voidTag(rec))}
      ${kvp('السبب', esc(rec.reason))}
      ${kvp('المنفِّذ', esc(rec.userName || ''))}
    </div>
    ${(rec.lines || []).length ? `<table class="grid"><thead><tr><th>#</th><th>البند</th><th>السعر</th><th>الكمية</th><th>القيمة</th></tr></thead><tbody>${rec.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td>${money(l.price)}</td><td>${l.qty}</td><td>${money(l.price * l.qty)}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="totals">
      <div><span>قيمة البنود المرتجعة</span><span>${money(rec.value)}</span></div>
      <div class="final"><span>المبلغ المردود</span><span>${money(rec.amount)}</span></div>
    </div>` + sheetFoot({ sign: '<div>المحاسب: ____________</div><div>استلمت المبلغ: ____________</div>', note: '' });
} else if (type === 'expense') {
  document.title = 'سند صرف ' + finNo.expense(rec.id);
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', 'سند صرف', 'رقم: ' + finNo.expense(rec.id), rec.date) + `
    <div class="info-grid">
      ${kvp('البند', esc(rec.category))}
      ${kvp('طريقة الدفع', esc(rec.method))}
      ${kvp('الوصف', esc(rec.desc))}
      ${kvp('المرجع', esc(rec.ref || '—'))}
      ${kvp('الحالة', voidTag(rec))}
      ${kvp('المنفِّذ', esc(rec.userName || ''))}
    </div>
    <div class="totals"><div class="final"><span>المبلغ المصروف</span><span>${money(rec.amount)}</span></div></div>` +
    sheetFoot({ sign: '<div>المحاسب: ____________</div><div>المستلم: ____________</div>', note: rec.void ? 'سند ملغى: ' + esc(rec.voidReason || '') : '' });
} else {
  document.title = 'تقرير إغلاق ' + finNo.close(rec.id);
  const items = { payments: DB.get('payments').filter(r => String(r.closeId) === String(rec.id) && !r.void), refunds: DB.get('refunds').filter(r => String(r.closeId) === String(rec.id)), expenses: DB.get('expenses').filter(r => String(r.closeId) === String(rec.id) && !r.void) };
  const row = (l, v, c) => `<div class="${c || ''}"><span>${l}</span><span>${money(v)}</span></div>`;
  const other = PAY_METHODS.filter(m => m !== 'نقد').map(m => { const o = (rec.other || {})[m] || { in: 0, refunds: 0, expenses: 0 }; return `<tr><td>${m}</td><td>${money(o.in)}</td><td>${money(o.refunds)}</td><td>${money(o.expenses)}</td><td>${money(finNum(o.in - o.refunds - o.expenses))}</td></tr>`; }).join('');
  const tbl = (head, rows) => rows.length ? `<table class="grid"><thead><tr>${head.map(h => '<th>' + h + '</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>` : '<p class="muted">—</p>';
  $('sheet').innerHTML = sheetHead('نظام العيادات الطبية', 'تقرير إغلاق الصندوق', 'رقم: ' + finNo.close(rec.id), rec.date) + `
    <div class="info-grid">
      ${kvp('الفترة', esc(rec.from) + (rec.from !== rec.to ? ' → ' + esc(rec.to) : ''))}
      ${kvp('أغلقه', esc(rec.userName || ''))}
      ${kvp('عدد الحركات', (rec.nIn || 0) + (rec.nRef || 0) + (rec.nExp || 0))}
      ${rec.note ? kvp('ملاحظة', esc(rec.note)) : ''}
    </div>
    <div class="totals" style="width:340px">
      ${row('رصيد الافتتاح', rec.opening)}
      ${row('＋ دفعات نقدية', rec.cashIn)}
      ${row('− مرتجعات نقدية', rec.cashRefunds)}
      ${row('− مصاريف نقدية', rec.cashExpenses)}
      ${row('المتوقع في الدرج', rec.expected)}
      ${row('المعدود فعلياً', rec.counted)}
      ${row('الفرق (معدود − متوقع)', rec.diff)}
      ${row('مورَّد / مسحوب', rec.deposit)}
      ${row('مُرحَّل للفترة القادمة', rec.carry, 'final')}
    </div>
    <h4 class="sub-h">غير النقدي</h4>
    ${tbl(['الطريقة', 'قبض', 'مرتجع', 'مصروف', 'الصافي'], [other])}
    <h4 class="sub-h">الدفعات (${items.payments.length})</h4>
    ${tbl(['السند', 'المريض', 'فاتورة', 'الطريقة', 'المبلغ'], items.payments.map(r => `<tr><td>${finNo.payment(r.id)}</td><td>${esc(patName(r.patient))}</td><td>#${r.invoice}</td><td>${esc(r.method)}</td><td>${money(r.amount)}</td></tr>`))}
    <h4 class="sub-h">المرتجعات (${items.refunds.length})</h4>
    ${tbl(['السند', 'المريض', 'فاتورة', 'السبب', 'المردود'], items.refunds.map(r => `<tr><td>${finNo.refund(r.id)}</td><td>${esc(patName(r.patient))}</td><td>#${r.invoice}</td><td>${esc(r.reason)}</td><td>${money(r.amount)}</td></tr>`))}
    <h4 class="sub-h">المصاريف (${items.expenses.length})</h4>
    ${tbl(['السند', 'البند', 'الوصف', 'الطريقة', 'المبلغ'], items.expenses.map(r => `<tr><td>${finNo.expense(r.id)}</td><td>${esc(r.category)}</td><td>${esc(r.desc)}</td><td>${esc(r.method)}</td><td>${money(r.amount)}</td></tr>`))}
    ` + sheetFoot({ sign: '<div>أمين الصندوق: ____________</div><div>المدير المالي: ____________</div>', note: '' });
}
hydrateIcons();
