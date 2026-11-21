buildLayout('supplies.html', 'اللوازم');
const CATS = ['مستهلكات', 'أدوات طبية', 'مواد تنظيف', 'قرطاسية', 'أخرى'].map(x => ({ value: x, label: x }));
const UNITS = ['قطعة', 'علبة', 'عبوة', 'رزمة', 'كرتونة', 'زجاجة'].map(x => ({ value: x, label: x }));
const st = r => { const q = Number(r.qty || 0), m = Number(r.min || 0); return { out: q <= 0, low: q > 0 && q <= m }; };
const used = id => DB.get('purchases').some(p => (p.lines || []).some(l => String(l.item) === String(id)));
const logSupply = (it, delta, reason) => DB.insert('supplylog', { date: new Date().toISOString(), item: it.id, name: it.name, delta, reason, user: me().fullName });
const W = can('supplies.write');

const crud = initCrud({
  table: 'supplies', single: 'مستلزم', newTitle: 'مستلزم جديد', icon: 'box', writePerm: 'supplies.write',
  fields: [
    { key: 'name', label: 'اسم المستلزم', required: true },
    { key: 'category', label: 'التصنيف', type: 'select', options: CATS, valueType: 'string', required: true },
    { key: 'unit', label: 'وحدة القياس', type: 'select', options: UNITS, valueType: 'string', required: true },
    { key: 'qty', label: 'الكمية', type: 'number', render: (v, r) => { const s = st(r); return `<span class="badge ${s.out ? 'red' : s.low ? 'orange' : 'green'}">${esc(v)}${s.out ? ' — نفد' : s.low ? ' — منخفض' : ''}</span>`; } },
    { key: 'min', label: 'حد إعادة الطلب', type: 'number' },
    { key: 'cost', label: 'سعر الشراء (للوحدة)', type: 'number', render: v => money(v) },
    { key: 'supplier', label: 'المورّد المعتاد', type: 'select', from: 'suppliers' },
    { key: 'active', label: 'مفعّل', type: 'checkbox' }
  ],
  validate: (o, editingId) => o.qty < 0 ? { msg: 'الكمية لا يمكن أن تكون سالبة', key: 'qty' }
    : o.cost < 0 ? { msg: 'السعر غير صحيح', key: 'cost' }
    : DB.get('supplies').some(s => norm(s.name) === norm(o.name) && String(s.id) !== String(editingId)) ? { msg: 'هذا المستلزم مسجّل مسبقاً', key: 'name' } : null,
  canDelete: r => used(r.id) ? 'لا يمكن حذف مستلزم موجود في مشتريات — عطّله بدلاً من ذلك' : '',
  rowActions: r => `<button class="btn btn-primary btn-sm" data-act="use" data-id="${r.id}">${icon('plus', 12)} صرف / تسوية</button> `,
  onAction: (act, id) => { if (act === 'use') openUse(id); }
});

$('content').insertAdjacentHTML('afterbegin', '<div class="stats" id="sStats"></div>');
$('content').insertAdjacentHTML('beforeend', `
  <div class="card table-wrap" style="padding:0"><div class="toolbar" style="padding:14px 14px 0"><h3 style="margin:0">آخر حركات المستلزمات</h3></div>
    <table class="grid"><thead><tr><th>التاريخ</th><th>المستلزم</th><th>الحركة</th><th>السبب</th><th>المستخدم</th></tr></thead><tbody id="logRows"></tbody></table></div>
  <div class="modal" id="uModal"><div class="modal-box" style="max-width:420px">
    <div class="modal-head"><h3 id="uTitle">صرف مستلزم</h3><button class="x" type="button" id="uClose" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <div class="form-grid" style="grid-template-columns:1fr">
      <div class="form-group"><label>نوع الحركة</label><select class="form-control" id="uKind"><option value="out">صرف / استهلاك</option><option value="damage">تالف / منتهي</option><option value="add">زيادة (جرد)</option></select></div>
      <div class="form-group"><label>الكمية</label><input class="form-control" id="uQty" type="number" min="1" value="1"></div>
      <div class="form-group"><label>ملاحظة</label><input class="form-control" id="uNote" placeholder="مثال: غرفة الكشف 2"></div></div>
    <div class="msg err" id="uMsg"></div>
    <div class="modal-foot"><button class="btn btn-success" id="uOk" type="button">تأكيد</button><button class="btn btn-danger" id="uCancel" type="button">إغلاق</button></div></div></div>`);
hydrateIcons();

function paint() {
  const xs = DB.get('supplies').filter(m => m.active !== false);
  const value = xs.reduce((t, m) => t + Number(m.qty || 0) * Number(m.cost || 0), 0);
  $('sStats').innerHTML = [['أصناف فعّالة', xs.length, 'box'], ['مخزون منخفض', xs.filter(m => st(m).low).length, 'alert'],
    ['نفدت', xs.filter(m => st(m).out).length, 'x'], ['قيمة المخزون', money(value), 'banknote']]
    .map(c => `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`).join('');
  const log = DB.get('supplylog').slice(-12).reverse();
  $('logRows').innerHTML = log.length ? log.map(l => `<tr><td>${esc(dateText(l.date))} ${esc(timeText(l.date))}</td><td>${esc(l.name)}</td>
    <td><span class="badge ${l.delta > 0 ? 'green' : 'orange'}">${l.delta > 0 ? '+' : ''}${l.delta}</span></td><td>${esc(l.reason)}</td><td>${esc(l.user)}</td></tr>`).join('')
    : emptyRow(5, 'box', 'لا توجد حركات بعد', 'تُسجَّل هنا المشتريات المستلمة وعمليات الصرف', '', '');
}
new MutationObserver(paint).observe(document.querySelector('#content tbody'), { childList: true });
paint();

let useId = null;
function openUse(id) { if (!W) return; useId = id; $('uTitle').textContent = 'حركة: ' + nameOf('supplies', id); $('uKind').value = 'out'; $('uQty').value = 1; $('uNote').value = ''; $('uMsg').textContent = ''; openModal('uModal'); }
$('uClose').onclick = $('uCancel').onclick = () => closeModal('uModal');
$('uOk').onclick = () => {
  if (!W) return;
  const n = Math.floor(Number($('uQty').value)), it = DB.find('supplies', useId), kind = $('uKind').value;
  if (!n || n < 1) { $('uMsg').textContent = 'أدخل كمية صحيحة'; return markInvalid($('uQty')); }
  if (kind !== 'add' && n > Number(it.qty)) { $('uMsg').textContent = 'الكمية أكبر من المتوفر (' + it.qty + ')'; return markInvalid($('uQty')); }
  busyBtn($('uOk'), () => {
    const delta = kind === 'add' ? n : -n, note = $('uNote').value.trim();
    DB.update('supplies', it.id, { qty: Number(it.qty) + delta });
    logSupply(it, delta, (kind === 'out' ? 'صرف' : kind === 'damage' ? 'تالف' : 'تسوية جرد') + (note ? ' — ' + note : ''));
    closeModal('uModal'); crud.render(); paint(); toast('تم تسجيل الحركة: ' + it.name, 'ok');
  });
};
