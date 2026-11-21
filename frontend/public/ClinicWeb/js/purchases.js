buildLayout('purchases.html', 'المشتريات');
const W = can('supplies.write');
const STATUS = { ordered: ['بانتظار الاستلام', 'orange'], received: ['مستلم', 'green'], cancelled: ['ملغي', 'red'] };
const due = p => p.status === 'cancelled' ? 0 : Math.max(0, Number(p.total || 0) - Number(p.paid || 0));
const logSupply = (it, delta, reason) => DB.insert('supplylog', { date: new Date().toISOString(), item: it.id, name: it.name, delta, reason, user: me().fullName });
let lines = [];
const supFilter = new URLSearchParams(location.search).get('supplier') || '';

$('content').innerHTML = `
  <div class="stats" id="pStats"></div>
  <div class="toolbar">
    ${W ? `<button class="btn btn-primary" id="pNew">${icon('plus')} طلب شراء جديد</button>` : ''}
    <select class="form-control" id="pStatus" style="max-width:190px"><option value="">كل الحالات</option><option value="ordered">بانتظار الاستلام</option><option value="received">مستلم</option><option value="unpaid">غير مسدّد</option><option value="cancelled">ملغي</option></select>
    <select class="form-control" id="pSup" style="max-width:200px"></select>
    <input class="form-control search" id="pQ" placeholder="بحث (مورّد، رقم فاتورة، مستلزم)...">
  </div>
  <div class="card table-wrap"><table class="grid"><thead><tr><th>الرقم</th><th>التاريخ</th><th>المورّد</th><th>فاتورة المورّد</th><th>الأصناف</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody id="pRows"></tbody></table></div>

  <div class="modal" id="pModal"><div class="modal-box" style="max-width:760px">
    <div class="modal-head"><h3>طلب شراء جديد</h3><button class="x" type="button" id="pClose" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <div class="form-grid">
      <div class="form-group"><label>المورّد</label><select class="form-control" id="mSup"></select></div>
      <div class="form-group"><label>التاريخ</label><input class="form-control" id="mDate" type="date"></div>
      <div class="form-group"><label>رقم فاتورة المورّد (اختياري)</label><input class="form-control" id="mInv"></div>
      <div class="form-group"><label>الحالة</label><select class="form-control" id="mStatus"><option value="received">تم الاستلام (يُضاف للمخزون الآن)</option><option value="ordered">طلب فقط (بانتظار الاستلام)</option></select></div>
    </div>
    <div class="card" style="margin:10px 0;padding:12px">
      <div class="form-grid" style="grid-template-columns:2fr 1fr 1fr auto;align-items:end">
        <div class="form-group"><label>المستلزم</label><select class="form-control" id="lItem"></select></div>
        <div class="form-group"><label>الكمية</label><input class="form-control" id="lQty" type="number" min="1" value="1"></div>
        <div class="form-group"><label>سعر الوحدة</label><input class="form-control" id="lCost" type="number" min="0" step="0.01" value="0"></div>
        <button class="btn btn-primary" id="lAdd" type="button">${icon('plus', 14)} إضافة</button>
      </div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>#</th><th>المستلزم</th><th>الكمية</th><th>السعر</th><th>المجموع</th><th></th></tr></thead><tbody id="lRows"></tbody></table></div>
    </div>
    <div class="form-grid">
      <div class="form-group"><label>الإجمالي</label><input class="form-control" id="mTotal" readonly value="0"></div>
      <div class="form-group"><label>المدفوع الآن</label><input class="form-control" id="mPaid" type="number" min="0" step="0.01" value="0"></div>
      <div class="form-group" style="grid-column:1/-1"><label>ملاحظات</label><input class="form-control" id="mNote"></div>
    </div>
    <div class="msg err" id="mMsg"></div>
    <div class="modal-foot"><button class="btn btn-success" id="mSave" type="button">حفظ</button><button class="btn btn-danger" id="mCancel" type="button">إغلاق</button></div>
  </div></div>

  <div class="modal" id="yModal"><div class="modal-box" style="max-width:420px">
    <div class="modal-head"><h3 id="yTitle">تسجيل دفعة</h3><button class="x" type="button" id="yClose" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <div class="form-grid" style="grid-template-columns:1fr">
      <div class="form-group"><label>المتبقي</label><input class="form-control" id="yDue" readonly></div>
      <div class="form-group"><label>المبلغ المدفوع</label><input class="form-control" id="yAmt" type="number" min="0.01" step="0.01"></div></div>
    <div class="msg err" id="yMsg"></div>
    <div class="modal-foot"><button class="btn btn-success" id="yOk" type="button">تسجيل</button><button class="btn btn-danger" id="yCancel" type="button">إغلاق</button></div>
  </div></div>`;
hydrateIcons();
const fillSup = () => { fillSelect($('pSup'), 'suppliers', { placeholder: 'كل الموردين' }); $('pSup').value = supFilter; };
fillSup();

function paint() {
  const all = DB.get('purchases');
  const ym = today().slice(0, 7);
  const live = all.filter(p => p.status !== 'cancelled');
  $('pStats').innerHTML = [
    ['مشتريات هذا الشهر', money(live.filter(p => (p.date || '').startsWith(ym)).reduce((t, p) => t + Number(p.total || 0), 0)), 'cart'],
    ['مستحق للموردين', money(live.reduce((t, p) => t + due(p), 0)), 'banknote'],
    ['بانتظار الاستلام', all.filter(p => p.status === 'ordered').length, 'clock']]
    .map(c => `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`).join('');
  const q = norm($('pQ').value.trim()), sf = $('pStatus').value, sup = $('pSup').value;
  const rows = all.filter(p => (!sup || String(p.supplier) === sup)
      && (!sf || (sf === 'unpaid' ? due(p) > 0 : p.status === sf))
      && (!q || norm(nameOf('suppliers', p.supplier) + ' ' + (p.invoiceNo || '') + ' ' + (p.lines || []).map(l => l.name).join(' ')).includes(q)))
    .sort((a, b) => Number(b.id) - Number(a.id));
  $('pRows').innerHTML = rows.length ? rows.map(p => {
    const s = STATUS[p.status] || STATUS.ordered, d = due(p);
    return `<tr><td>${p.id}</td><td>${esc(p.date)}</td><td>${esc(nameOf('suppliers', p.supplier))}</td><td>${esc(p.invoiceNo || '—')}</td>
      <td>${(p.lines || []).length}</td><td>${money(p.total)}</td><td>${money(p.paid)}</td>
      <td>${p.status === 'cancelled' ? '—' : `<span class="badge ${d > 0 ? 'orange' : 'green'}">${money(d)}</span>`}</td>
      <td><span class="badge ${s[1]}">${s[0]}</span></td>
      <td><a class="btn btn-gray btn-sm" href="purchaseprint.html?id=${p.id}">${icon('printer', 12)} عرض / طباعة</a>
      ${W && p.status === 'ordered' ? ` <button class="btn btn-success btn-sm" data-act="recv" data-id="${p.id}">استلام</button>` : ''}
      ${W && d > 0 ? ` <button class="btn btn-primary btn-sm" data-act="pay" data-id="${p.id}">دفعة</button>` : ''}
      ${W && p.status === 'ordered' && !Number(p.paid) ? ` <button class="btn btn-danger btn-sm" data-act="cancel" data-id="${p.id}">إلغاء</button>` : ''}</td></tr>`;
  }).join('') : emptyRow(10, 'cart', all.length ? 'لا نتائج مطابقة' : 'لا توجد مشتريات بعد', all.length ? 'جرّب تغيير الفلاتر' : 'سجّل أول طلب شراء من المورّدين', '', '');
}
['pQ', 'pStatus', 'pSup'].forEach(id => $(id).addEventListener('input', paint));
paint();

$('pRows').onclick = e => {
  const b = e.target.closest('button[data-act]'); if (!b || !W) return;
  const id = b.dataset.id, p = DB.find('purchases', id);
  if (b.dataset.act === 'recv') receive(p, b);
  if (b.dataset.act === 'pay') openPay(p);
  if (b.dataset.act === 'cancel') { DB.update('purchases', id, { status: 'cancelled' }); paint(); toast('تم إلغاء طلب الشراء #' + id, 'ok'); }
};

function doReceive(p) {
  (p.lines || []).forEach(l => {
    const it = DB.find('supplies', l.item); if (!it) return;
    DB.update('supplies', it.id, { qty: Number(it.qty) + Number(l.qty), cost: Number(l.cost) });
    logSupply(it, Number(l.qty), 'استلام مشتريات #' + p.id);
  });
  DB.update('purchases', p.id, { status: 'received', receivedAt: new Date().toISOString() });
}
function receive(p, btn) {
  if (p.status !== 'ordered') return;
  busyBtn(btn, () => { doReceive(p); paint(); toast('تم استلام الطلب وإضافته للمخزون', 'ok'); });
}

/* ---- طلب جديد ---- */
const fillItems = () => { fillSelect($('lItem'), 'supplies', { activeOnly: true, placeholder: '-- اختر المستلزم --' }); };
function costOfSel() { const it = DB.find('supplies', $('lItem').value); $('lCost').value = it ? it.cost : 0; }
$('lItem').onchange = costOfSel;
function calc() { const t = lines.reduce((s, l) => s + l.sum, 0); $('mTotal').value = t; return t; }
function renderLines() {
  $('lRows').innerHTML = lines.length ? lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td>${l.qty}</td><td>${money(l.cost)}</td><td>${money(l.sum)}</td>
    <td><button class="btn btn-danger btn-sm" type="button" data-rm="${i}">${icon('x', 12)}</button></td></tr>`).join('')
    : '<tr><td colspan="6" class="muted" style="text-align:center">لم تُضف أصناف بعد</td></tr>';
  calc();
}
$('lRows').onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; lines.splice(Number(b.dataset.rm), 1); renderLines(); };
$('lAdd').onclick = () => {
  const it = DB.find('supplies', $('lItem').value), qty = Math.floor(Number($('lQty').value)), cost = Number($('lCost').value);
  if (!it) { $('mMsg').textContent = 'اختر المستلزم'; return markInvalid($('lItem')); }
  if (!qty || qty < 1) { $('mMsg').textContent = 'أدخل كمية صحيحة'; return markInvalid($('lQty')); }
  if (!(cost >= 0)) { $('mMsg').textContent = 'سعر غير صحيح'; return markInvalid($('lCost')); }
  $('mMsg').textContent = '';
  const ex = lines.find(l => String(l.item) === String(it.id) && Number(l.cost) === cost);
  if (ex) { ex.qty += qty; ex.sum = ex.qty * ex.cost; } else lines.push({ item: it.id, name: it.name, qty, cost, sum: qty * cost });
  $('lItem').value = ''; $('lQty').value = 1; $('lCost').value = 0; renderLines();
};
if (W) $('pNew').onclick = () => {
  lines = []; fillSelect($('mSup'), 'suppliers', { activeOnly: true, placeholder: '-- اختر المورّد --' }); fillItems();
  if (supFilter) $('mSup').value = supFilter;
  $('mDate').value = today(); $('mInv').value = ''; $('mStatus').value = 'received'; $('mPaid').value = 0; $('mNote').value = ''; $('mMsg').textContent = '';
  renderLines(); openModal('pModal');
};
$('pClose').onclick = $('mCancel').onclick = () => closeModal('pModal');
$('mSave').onclick = () => {
  if (!W) return;
  const total = calc(), paid = Number($('mPaid').value) || 0;
  if (!$('mSup').value) { $('mMsg').textContent = 'اختر المورّد'; return markInvalid($('mSup')); }
  if (!$('mDate').value) { $('mMsg').textContent = 'أدخل التاريخ'; return markInvalid($('mDate')); }
  if (!lines.length) { $('mMsg').textContent = 'أضف صنفاً واحداً على الأقل'; return markInvalid($('lItem')); }
  if (paid < 0 || paid > total) { $('mMsg').textContent = 'المدفوع لا يمكن أن يتجاوز الإجمالي'; return markInvalid($('mPaid')); }
  busyBtn($('mSave'), () => {
    const p = DB.insert('purchases', {
      date: $('mDate').value, supplier: Number($('mSup').value), invoiceNo: $('mInv').value.trim(), status: 'ordered',
      lines: lines.map(l => Object.assign({}, l)), total, paid, note: $('mNote').value.trim(), user: me().fullName,
      payments: paid > 0 ? [{ date: new Date().toISOString(), amount: paid, user: me().fullName }] : []
    });
    if ($('mStatus').value === 'received') doReceive(p);
    closeModal('pModal'); paint(); toast('تم حفظ طلب الشراء #' + p.id, 'ok');
  });
};

/* ---- دفعة ---- */
let payId = null;
function openPay(p) { payId = p.id; $('yTitle').textContent = 'دفعة لطلب #' + p.id; $('yDue').value = money(due(p)); $('yAmt').value = due(p); $('yMsg').textContent = ''; openModal('yModal'); }
$('yClose').onclick = $('yCancel').onclick = () => closeModal('yModal');
$('yOk').onclick = () => {
  const p = DB.find('purchases', payId), a = Number($('yAmt').value);
  if (!(a > 0)) { $('yMsg').textContent = 'أدخل مبلغاً صحيحاً'; return markInvalid($('yAmt')); }
  if (a > due(p)) { $('yMsg').textContent = 'المبلغ أكبر من المتبقي'; return markInvalid($('yAmt')); }
  busyBtn($('yOk'), () => {
    DB.update('purchases', p.id, { paid: Number(p.paid || 0) + a, payments: (p.payments || []).concat([{ date: new Date().toISOString(), amount: a, user: me().fullName }]) });
    closeModal('yModal'); paint(); toast('تم تسجيل الدفعة', 'ok');
  });
};
