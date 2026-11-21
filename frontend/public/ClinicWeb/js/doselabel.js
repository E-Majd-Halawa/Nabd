buildLayout('doselabel.html', 'ملصقات الجرعة');
const r = DB.find('rx', new URLSearchParams(location.search).get('id'));
const own = ownDoctor();
const UNIT = { 'أقراص': 'قرص', 'كبسولات': 'كبسولة', 'حقن': 'حقنة', 'قطرة': 'قطرات', 'بخاخ': 'بخّة' };
if (!r || r.status === RX_ST.cancel || (own != null && String(r.doctor) !== own) || !r.items.some(i => i.dispensed > 0)) {
  $('content').innerHTML = `<div class="actions no-print" style="margin:0 0 14px"><a class="btn btn-gray" href="rx.html">رجوع</a></div><div class="card"><p>لا توجد أدوية مصروفة في هذه الوصفة لطباعة ملصقاتها (أو الوصفة غير متاحة لك).</p></div>`;
} else {
  const p = DB.find('patients', r.patient) || {}, f = k => fieldAllowed('patient', k);
  const lines = r.items.map((it, i) => ({ it, i })).filter(x => x.it.dispensed > 0);
  const copies = {};
  $('content').innerHTML = `<div class="actions no-print label-tools">
      <button class="btn btn-primary" id="pBtn" type="button">${icon('printer')} طباعة الملصقات</button>
      <label class="inline-f">المقاس <select class="form-control" id="lSize"><option value="80x50">ملصق 80×50 مم (طابعة ملصقات)</option><option value="a4">ورقة A4 (عدة ملصقات)</option></select></label>
      <a class="btn btn-gray" href="rx.html">رجوع</a></div>
    <div class="card no-print"><b>وصفة #${r.id}</b> — ${f('name') ? esc(p.name) : '#' + p.id}
      <div class="copies">${lines.map(x => `<label class="inline-f">${esc(x.it.name)} ${esc(x.it.strength || '')} <input class="form-control" type="number" min="0" max="9" value="1" data-c="${x.i}" style="width:64px"> نسخة</label>`).join('')}</div></div>
    <div class="labels" id="labels"></div><style id="pageCss"></style>`;
  const paint = () => {
    $('labels').className = 'labels ' + ($('lSize').value === 'a4' ? 'a4' : 'th');
    $('pageCss').textContent = $('lSize').value === 'a4' ? '@media print{@page{size:A4;margin:8mm}}' : '@media print{@page{size:80mm 50mm;margin:0}}';
    let h = '';
    lines.forEach(x => {
      const it = x.it, n = Math.max(0, Math.min(9, Number(document.querySelector(`[data-c="${x.i}"]`).value) || 0));
      const unit = UNIT[it.form] || 'وحدة', lots = it.lots || [], first = lots.slice().sort((a, b) => String(a.expiry || '9').localeCompare(String(b.expiry || '9')))[0];
      const one = `<div class="dl">
        <div class="dl-top"><b>${esc(brandName('نظام العيادات الطبية'))}</b><span>${esc(dateText(r.dispensedAt || r.created))}</span></div>
        <div class="dl-pt">${f('name') ? esc(p.name) : '#' + p.id}</div>
        <div class="dl-med">${esc(it.name)} <small>${esc(it.strength || '')} · ${esc(it.form || '')}</small></div>
        <div class="dl-dose">${esc(it.units)} ${esc(unit)} — ${esc(it.freq)}</div>
        <div class="dl-meta"><span>المدة: ${esc(it.days)} يوم</span><span>الكمية المصروفة: ${esc(it.dispensed)}</span></div>
        ${it.note ? `<div class="dl-note">${esc(it.note)}</div>` : ''}
        ${f('allergies') && p.allergies ? `<div class="dl-warn">حساسية: ${esc(p.allergies)}</div>` : ''}
        <div class="dl-foot"><span>${first ? 'دفعة ' + esc(first.lot || '—') + (first.expiry ? ' · تنتهي <bdi>' + esc(first.expiry) + '</bdi>' : '') : ''}</span><span>${esc(r.dispensedBy || '')} · وصفة ${esc(r.id)}</span></div>
        <div class="dl-keep">يُحفظ بعيداً عن متناول الأطفال</div></div>`;
      for (let k = 0; k < n; k++) h += one;
    });
    $('labels').innerHTML = h || '<p class="muted no-print">اختر عدد النسخ</p>';
  };
  $('lSize').onchange = paint;
  document.querySelectorAll('[data-c]').forEach(i => i.oninput = paint);
  $('pBtn').onclick = () => window.print();
  paint();
}
hydrateIcons();
