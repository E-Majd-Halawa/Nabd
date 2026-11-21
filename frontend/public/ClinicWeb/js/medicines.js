buildLayout('medicines.html', 'المخزون الدوائي');
const FORMS = ['أقراص', 'كبسولات', 'شراب', 'حقن', 'كريم', 'قطرة', 'بخاخ', 'محلول'].map(x => ({ value: x, label: x }));
const used = id => DB.get('rx').some(r => r.items.some(i => String(i.med) === String(id)));
refreshMedStock();                                           // الدفعات تنتهي مع مرور الأيام: نعيد الاحتساب عند فتح الصفحة

const crud = initCrud({
  table: 'medicines', single: 'دواء', newTitle: 'دواء جديد', icon: 'package', writePerm: 'medicines.write',
  fields: [
    { key: 'name', label: 'اسم الدواء (التجاري)', required: true },
    { key: 'generic', label: 'المادة الفعّالة (لاقتراح البدائل)', required: true },
    { key: 'form', label: 'الشكل', type: 'select', options: FORMS, valueType: 'string', required: true },
    { key: 'strength', label: 'التركيز', required: true },
    { key: 'barcode', label: 'الباركود (امسحه بالماسح)', table: false },
    { key: 'qty', label: 'الكمية', type: 'number', newOnly: true, render: (v, r) => { const s = medStatus(r); return `<span class="badge ${s.out ? 'red' : s.low ? 'orange' : 'green'}">${esc(v)}${s.out ? ' — نفد' : s.low ? ' — منخفض' : ''}</span>${Number(r.expiredQty) ? ` <span class="badge red" title="دفعات منتهية بانتظار الشطب">+${esc(r.expiredQty)} منتهية</span>` : ''}`; } },
    { key: 'lot', label: 'رقم الدفعة الأولى', table: false, newOnly: true },
    { key: 'expiry', label: 'انتهاء الدفعة الأولى', type: 'date', newOnly: true, render: (v, r) => { const s = medStatus(r); return v ? `<span class="badge ${s.expired ? 'red' : s.soon ? 'orange' : 'green'}">${esc(v)}${s.expired ? ' — منتهي' : s.soon ? ' — ' + s.days + ' يوم' : ''}</span>` : '—'; } },
    { key: 'min', label: 'حد إعادة الطلب', type: 'number' },
    { key: 'price', label: 'السعر', type: 'number', render: v => money(v) },
    { key: 'keys', label: 'كلمات الحساسية (مفصولة بفاصلة)', table: false },
    { key: 'active', label: 'مفعّل', type: 'checkbox' }
  ],
  validate: (o, editingId) => {
    if (!editingId && o.qty < 0) return { msg: 'الكمية لا يمكن أن تكون سالبة', key: 'qty' };
    if (!editingId && o.qty > 0 && !o.expiry) return { msg: 'أدخل تاريخ انتهاء الدفعة الأولى', key: 'expiry' };
    if (o.price < 0) return { msg: 'السعر غير صحيح', key: 'price' };
    if (o.barcode && DB.get('medicines').some(m => String(m.id) !== String(editingId) && m.barcode && m.barcode === o.barcode)) return { msg: 'هذا الباركود مسجّل لدواء آخر', key: 'barcode' };
    return null;
  },
  afterSave: (id, o, isNew) => {
    if (isNew) {
      DB.update('medicines', id, { batched: true, expiredQty: 0 });
      if (o.qty > 0) { receiveBatch(id, { lot: o.lot || 'افتتاحي', expiry: o.expiry, qty: o.qty, note: 'رصيد افتتاحي' }); logStock(DB.find('medicines', id), o.qty, 'رصيد افتتاحي — دفعة ' + (o.lot || 'افتتاحي')); }
    }
    refreshMedStock();
  },
  canDelete: r => used(r.id) ? 'لا يمكن حذف دواء وُصف في وصفات — عطّله بدلاً من ذلك' : '',
  rowActions: r => `<button class="btn btn-primary btn-sm" data-act="recv" data-id="${r.id}">${icon('plus', 12)} استلام</button> <button class="btn btn-gray btn-sm" data-act="lots" data-id="${r.id}">${icon('package', 12)} الدفعات</button>`,
  onAction: (act, id) => { if (act === 'recv') openRecv(id); if (act === 'lots') openLots(id); }
});

$('content').insertAdjacentHTML('afterbegin', '<div class="stats" id="mStats"></div>');
$('content').insertAdjacentHTML('beforeend', `
  <div class="card table-wrap" style="padding:0"><div class="toolbar" style="padding:14px 14px 0"><h3 style="margin:0">آخر حركات المخزون</h3></div>
    <table class="grid"><thead><tr><th>التاريخ</th><th>الدواء</th><th>الحركة</th><th>السبب</th><th>المستخدم</th></tr></thead><tbody id="logRows"></tbody></table></div>
  <div class="modal" id="rModal"><div class="modal-box" style="max-width:440px">
    <div class="modal-head"><h3 id="rTitle">استلام دفعة</h3><button class="x" type="button" id="rClose" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <div class="form-grid" style="grid-template-columns:1fr 1fr"><div class="form-group"><label for="rLot">رقم الدفعة (Lot)</label><input class="form-control" id="rLot" placeholder="مثال: B2411"></div>
      <div class="form-group"><label for="rQty">الكمية المستلمة</label><input class="form-control" id="rQty" type="number" min="1" value="10"></div>
      <div class="form-group"><label for="rExp">تاريخ انتهاء هذه الدفعة</label><input class="form-control" id="rExp" type="date"></div>
      <div class="form-group"><label for="rNote">ملاحظة</label><input class="form-control" id="rNote" placeholder="رقم الفاتورة / المورّد"></div></div>
    <p class="muted" style="margin:8px 2px 0">كل استلام يُسجَّل كدفعة مستقلة بتاريخ انتهائها، ويُصرف الأقدم انتهاءً أولاً تلقائياً.</p>
    <div class="msg err" id="rMsg"></div>
    <div class="modal-foot"><button class="btn btn-success" id="rOk" type="button">تأكيد الاستلام</button><button class="btn btn-danger" id="rCancel" type="button">إغلاق</button></div></div></div>
  <div class="modal" id="lModal"><div class="modal-box" style="max-width:720px">
    <div class="modal-head"><h3 id="lTitle">الدفعات</h3><button class="x" type="button" id="lClose" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <div class="table-wrap"><table class="grid"><thead><tr><th>ترتيب الصرف</th><th>الدفعة</th><th>الانتهاء</th><th>المتبقي</th><th>الاستلام</th><th></th></tr></thead><tbody id="lRows"></tbody></table></div>
    <div class="msg err" id="lMsg"></div>
    <div class="modal-foot"><button class="btn btn-danger" id="lCancel" type="button">إغلاق</button></div></div></div>`);
hydrateIcons();

function paint() {
  const ms = DB.get('medicines').filter(m => m.active !== false);
  $('mStats').innerHTML = [['أصناف فعّالة', ms.length, 'package'], ['مخزون منخفض', ms.filter(m => medStatus(m).low).length, 'alert'],
    ['تنتهي خلال 60 يوماً', ms.filter(m => medStatus(m).soon).length, 'clock'], ['منتهية الصلاحية', ms.filter(m => medStatus(m).expired || Number(m.expiredQty) > 0).length, 'x']]
    .map(c => `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`).join('');
  const log = DB.get('stocklog').slice(-12).reverse();
  $('logRows').innerHTML = log.length ? log.map(l => `<tr><td>${esc(dateText(l.date))} ${esc(timeText(l.date))}</td><td>${esc(l.name)}</td>
    <td><span class="badge ${l.delta > 0 ? 'green' : 'orange'}">${l.delta > 0 ? '+' : ''}${l.delta}</span></td><td>${esc(l.reason)}</td><td>${esc(l.user)}</td></tr>`).join('')
    : emptyRow(5, 'package', 'لا توجد حركات بعد', 'تُسجَّل هنا عمليات الاستلام والصرف', '', '');
}
new MutationObserver(paint).observe(document.querySelector('#content tbody'), { childList: true });
paint();

/* ---- استلام دفعة ---- */
let recvId = null;
function openRecv(id) { if (!can('medicines.write')) return; recvId = id; $('rTitle').textContent = 'استلام دفعة: ' + nameOf('medicines', id); $('rQty').value = 10; $('rExp').value = ''; $('rLot').value = ''; $('rNote').value = ''; $('rMsg').textContent = ''; openModal('rModal'); }
$('rClose').onclick = $('rCancel').onclick = () => closeModal('rModal');
$('rOk').onclick = () => {
  if (!can('medicines.write')) return;
  const n = Number($('rQty').value), m = DB.find('medicines', recvId), lot = $('rLot').value.trim(), exp = $('rExp').value;
  if (!lot) { $('rMsg').textContent = 'أدخل رقم الدفعة'; return markInvalid($('rLot')); }
  if (!n || n < 1) { $('rMsg').textContent = 'أدخل كمية صحيحة'; return markInvalid($('rQty')); }
  if (!exp) { $('rMsg').textContent = 'أدخل تاريخ انتهاء الدفعة'; return markInvalid($('rExp')); }
  if (exp < today()) { $('rMsg').textContent = 'تاريخ الانتهاء في الماضي — لا يمكن استلام دفعة منتهية'; return markInvalid($('rExp')); }
  if (DB.get('medbatches').some(b => String(b.med) === String(m.id) && b.lot === lot && b.expiry === exp)) { $('rMsg').textContent = 'هذه الدفعة مسجّلة سابقاً بنفس الرقم والانتهاء'; return markInvalid($('rLot')); }
  busyBtn($('rOk'), () => {
    receiveBatch(m.id, { lot, expiry: exp, qty: n, note: $('rNote').value.trim() });
    logStock(m, n, `استلام — دفعة ${lot} (تنتهي ${exp})` + ($('rNote').value.trim() ? ' — ' + $('rNote').value.trim() : ''));
    closeModal('rModal'); crud.render(); paint(); toast('تم استلام ' + n + ' من ' + m.name + ' (دفعة ' + lot + ')', 'ok');
  });
};

/* ---- جدول الدفعات + شطب المنتهي ---- */
let lotsId = null;
function openLots(id) {
  lotsId = id; const m = DB.find('medicines', id); if (!m) return;
  $('lTitle').textContent = 'دفعات: ' + m.name + ' ' + (m.strength || ''); $('lMsg').textContent = '';
  const bs = medBatches(id);
  let rank = 0;
  $('lRows').innerHTML = bs.length ? bs.map(b => {
    const s = batchInfo(b), live = Number(b.qty) > 0 && !s.expired, r = live ? ++rank : '';
    return `<tr class="${Number(b.qty) > 0 ? '' : 'muted'}"><td>${live ? (r === 1 ? '<span class="badge green">يُصرف أولاً</span>' : '#' + r) : '—'}</td><td>${esc(b.lot || '—')}</td>
      <td><span class="badge ${s.expired ? 'red' : s.soon ? 'orange' : 'green'}">${esc(b.expiry || '—')}${s.expired ? ' — منتهية' : s.soon ? ' — ' + s.days + ' يوم' : ''}</span></td>
      <td>${esc(b.qty)}</td><td>${esc(dateText(b.received))}</td>
      <td>${s.expired && Number(b.qty) > 0 ? `<button class="btn btn-danger btn-sm" type="button" data-wo="${b.id}">شطب (إتلاف)</button>` : ''}</td></tr>`;
  }).join('') : emptyRow(6, 'package', 'لا توجد دفعات', 'استلم كمية لإنشاء أول دفعة', '', '');
  openModal('lModal');
}
$('lClose').onclick = $('lCancel').onclick = () => closeModal('lModal');
$('lRows').onclick = e => {
  const b = e.target.closest('[data-wo]'); if (!b || !can('medicines.write')) return;
  const bt = DB.find('medbatches', b.dataset.wo), m = DB.find('medicines', lotsId);
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'تأكيد الشطب: ' + bt.qty + ' وحدة'; return; }   // ضغطتان لتفادي الخطأ
  DB.update('medbatches', bt.id, { qty: 0 }); refreshMedStock();
  logStock(m, -Number(bt.qty), `شطب دفعة منتهية ${bt.lot} (انتهت ${bt.expiry})`);
  openLots(lotsId); crud.render(); paint(); toast('تم شطب الدفعة المنتهية', 'ok');
};
