buildLayout('suppliers.html', 'الموردون');

const usedBy = id => DB.get('purchases').some(p => String(p.supplier) === String(id)) || DB.get('supplies').some(s => String(s.supplier) === String(id));
const dueOf = id => DB.get('purchases').filter(p => String(p.supplier) === String(id) && p.status !== 'cancelled')
  .reduce((s, p) => s + Math.max(0, Number(p.total || 0) - Number(p.paid || 0)), 0);

const crud = initCrud({
  table: 'suppliers', single: 'مورّد', newTitle: 'مورّد جديد', icon: 'truck', writePerm: 'supplies.write',
  fields: [
    { key: 'name', label: 'اسم المورّد', required: true },
    { key: 'phone', label: 'الهاتف' },
    { key: 'address', label: 'العنوان', table: false },
    { key: 'note', label: 'ملاحظات', table: false },
    { key: 'active', label: 'مفعّل', type: 'checkbox' }
  ],
  validate: (o, editingId) => DB.get('suppliers').some(s => norm(s.name) === norm(o.name) && String(s.id) !== String(editingId)) ? { msg: 'اسم المورّد مسجّل مسبقاً', key: 'name' } : null,
  canDelete: r => usedBy(r.id) ? 'لا يمكن حذف مورّد مرتبط بمشتريات أو مستلزمات — عطّله بدلاً من ذلك' : ''
});

$('content').insertAdjacentHTML('beforeend', `
  <div class="card table-wrap" style="padding:0"><div class="toolbar" style="padding:14px 14px 0"><h3 style="margin:0">مستحقات الموردين</h3></div>
    <table class="grid"><thead><tr><th>المورّد</th><th>الهاتف</th><th>المتبقي للدفع</th><th></th></tr></thead><tbody id="dueRows"></tbody></table></div>`);

function paintDue() {
  const rows = DB.get('suppliers').map(s => ({ s, d: dueOf(s.id) })).filter(x => x.d > 0).sort((a, b) => b.d - a.d);
  $('dueRows').innerHTML = rows.length
    ? rows.map(x => `<tr><td>${esc(x.s.name)}</td><td>${esc(x.s.phone || '')}</td><td><span class="badge orange">${money(x.d)}</span></td><td><a class="btn btn-gray btn-sm" href="purchases.html?supplier=${x.s.id}">عرض المشتريات</a></td></tr>`).join('')
      + `<tr><td colspan="2"><b>الإجمالي</b></td><td><b>${money(rows.reduce((t, x) => t + x.d, 0))}</b></td><td></td></tr>`
    : emptyRow(4, 'truck', 'لا مستحقات للموردين', 'تظهر هنا المبالغ غير المسدّدة من المشتريات', '', '');
}
new MutationObserver(paintDue).observe(document.querySelector('#content tbody'), { childList: true });
paintDue();
