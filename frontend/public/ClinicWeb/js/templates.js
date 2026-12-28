buildLayout('templates.html', 'قوالب الكشف');
/* إدارة قوالب التشخيص والوصفات. الطبيب: قوالبه الخاصة وحده (+ «مكتبة العيادة» للنسخ منها فقط). المدير: المكتبة المشتركة. */
const OWN = ownDoctor();
const CAN_ADD = can('templates.write') || can('templates.shared');
let kind = 'dx', scope = OWN != null ? 'mine' : 'lib', q = '', editing = null, rows = [];

$('content').innerHTML = `
  <div class="view-bar"><div class="seg" id="tpTabs"><button type="button" data-k="dx" class="on">${icon('stethoscope')} قوالب التشخيص</button><button type="button" data-k="rx">${icon('pill')} قوالب الوصفات</button></div>
    ${OWN != null ? `<div class="seg" id="tpScope"><button type="button" data-s="mine" class="on">${icon('user')} قوالبي</button><button type="button" data-s="lib">${icon('file-text')} مكتبة العيادة</button></div>` : ''}</div>
  <div class="toolbar">${CAN_ADD ? `<button class="btn btn-primary" id="tpAdd" type="button">${icon('plus')} قالب جديد</button>` : ''}<input class="form-control search" id="tpQ" placeholder="بحث..."></div>
  <div class="card table-wrap"><table class="grid"><thead><tr><th>الاسم</th><th>النوع</th><th>المحتوى</th><th>إجراء</th></tr></thead><tbody id="tpRows"></tbody></table></div>
  <div class="modal" id="tpModal"><div class="modal-box tp-box">
    <div class="modal-head"><h3 id="tpTitle"></h3><button class="x" type="button" id="tpX" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <form id="tpForm"><div class="form-grid" id="tpFields" style="grid-template-columns:1fr"></div><div class="msg err" id="tpMsg"></div>
      <div class="modal-foot"><button class="btn btn-success" type="submit">حفظ القالب</button><button class="btn btn-danger" type="button" id="tpCancel">إغلاق</button></div></form></div></div>`;

const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
function render() {
  const list = (scope === 'lib' ? TPL.library(kind) : TPL.list(kind)).filter(t => !q || norm(t.name + ' ' + (t.diagnosis || '') + ' ' + (t.items || []).map(i => i.name).join(' ')).includes(norm(q)));
  $('tpRows').innerHTML = list.length ? list.map(t => {
    const shared = t.doctor == null;
    const body = kind === 'dx'
      ? `<b>${esc(clip(t.diagnosis, 70))}</b>${t.complaint ? `<div class="muted">${esc(clip(t.complaint, 80))}</div>` : ''}${Number(t.followDays) > 0 ? `<div class="muted">متابعة بعد ${t.followDays} يوم</div>` : ''}`
      : t.items.map(i => `<div>${esc(i.name)} ${esc(i.strength || '')} <span class="muted">— ${esc(i.units || 1)} × ${esc(i.freq)}، ${esc(i.days)} يوم</span></div>`).join('');
    const acts = [];
    if (TPL.canEdit(t)) acts.push(`<button class="btn btn-primary btn-sm" data-e="${t.id}">${icon('edit')} تعديل</button><button class="btn btn-danger btn-sm" data-d="${t.id}">${icon('trash')}</button>`);
    else if (shared && can('templates.write')) acts.push(`<button class="btn btn-gray btn-sm" data-c="${t.id}" title="نسخة خاصة بك للتعديل">${icon('plus')} نسخ إلى قوالبي</button>`);
    return `<tr><td><b>${esc(t.name)}</b></td><td><span class="badge ${shared ? 'blue' : 'green'}">${shared ? 'مكتبة العيادة' : 'خاص بي'}</span></td><td>${body}</td><td>${acts.join(' ')}</td></tr>`;
  }).join('') : emptyRow(4, 'file-text', scope === 'lib' ? 'المكتبة فارغة' : 'لا توجد قوالب خاصة بك بعد', scope === 'lib' ? '' : (CAN_ADD ? 'أضف قالباً، أو احفظ كشفك/وصفتك كقالب من شاشة الكشف، أو انسخ من «مكتبة العيادة»' : ''), '', '');
  hydrateIcons($('tpRows'));
}

/* ---------- نموذج القالب ---------- */
const field = (id, label, val, area, extra) => `<div class="form-group"><label for="${id}">${label}</label>${area ? `<textarea class="form-control" id="${id}" rows="2">${esc(val)}</textarea>` : `<input class="form-control" id="${id}" ${extra || ''} value="${esc(val)}">`}</div>`;
const medOptions = sel => { const ms = DB.get('medicines').filter(m => m.active !== false); const keys = ms.map(m => m.name + '|' + m.strength);
  const extra = sel && !keys.includes(sel) ? `<option value="${esc(sel)}" selected>${esc(sel.replace('|', ' '))} (غير متوفر حالياً)</option>` : '';
  return extra + ms.map(m => { const k = m.name + '|' + m.strength; return `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(m.name + ' ' + m.strength + ' — ' + m.form)}</option>`; }).join(''); };
function drawRows() {
  $('rxRows').innerHTML = rows.map((r, i) => `<div class="tp-row" data-i="${i}">
    <select class="form-control" data-f="med">${medOptions(r.name ? r.name + '|' + r.strength : '')}</select>
    <input class="form-control" data-f="units" type="number" min="0.5" step="0.5" value="${esc(r.units)}" title="عدد الوحدات / جرعة">
    <select class="form-control" data-f="freq">${FREQS.map(f => `<option ${f[0] === r.freq ? 'selected' : ''}>${f[0]}</option>`).join('')}</select>
    <input class="form-control" data-f="days" type="number" min="1" value="${esc(r.days)}" title="المدة بالأيام">
    <input class="form-control" data-f="note" placeholder="تعليمات" value="${esc(r.note || '')}">
    <button class="btn btn-danger btn-sm" type="button" data-rm="${i}" aria-label="حذف">${icon('x', 14)}</button></div>`).join('') || '<div class="np-empty">أضف دواءً واحداً على الأقل</div>';
  hydrateIcons($('rxRows'));
}
function openForm(t) {
  editing = t ? t.id : null; $('tpMsg').textContent = '';
  $('tpTitle').textContent = (t ? 'تعديل' : 'قالب جديد') + (kind === 'dx' ? ' — تشخيص' : ' — وصفة');
  const v = t || {};
  if (kind === 'dx') {
    $('tpFields').innerHTML = field('t_name', 'اسم القالب <span class="req">*</span>', v.name || '', false, 'maxlength="60"') + field('t_complaint', 'الشكوى الرئيسية', v.complaint, true) + field('t_history', 'التاريخ المرضي / الفحص', v.history, true)
      + field('t_diagnosis', 'التشخيص <span class="req">*</span>', v.diagnosis, true) + field('t_notes', 'ملاحظات / تعليمات للمريض', v.notes, true) + field('t_follow', 'المتابعة بعد (أيام) — 0 بلا متابعة', v.followDays || 0, false, 'type="number" min="0"');
  } else {
    rows = (v.items || []).map(i => Object.assign({}, i));
    $('tpFields').innerHTML = field('t_name', 'اسم القالب <span class="req">*</span>', v.name || '', false, 'maxlength="60"')
      + `<div class="form-group"><label>الأدوية</label><div id="rxRows"></div><button class="btn btn-gray btn-sm" type="button" id="rxAddRow" style="margin-top:8px">${icon('plus')} إضافة دواء</button></div>`;
    drawRows();
  }
  hydrateIcons($('tpFields')); openModal('tpModal');
}
$('tpModal').addEventListener('input', e => { const r = e.target.closest('.tp-row'); if (!r) return; const f = e.target.dataset.f, o = rows[r.dataset.i];
  if (f === 'med') { const [n, s] = e.target.value.split('|'); o.name = n; o.strength = s; } else if (f) o[f] = e.target.value; });
$('tpModal').onclick = e => {
  const rm = e.target.closest('[data-rm]'); if (rm) { rows.splice(Number(rm.dataset.rm), 1); drawRows(); }
  if (e.target.closest('#rxAddRow')) { const m = DB.get('medicines').find(m => m.active !== false) || {}; rows.push({ name: m.name || '', strength: m.strength || '', units: 1, freq: FREQS[0][0], days: 5, note: '' }); drawRows(); }
};
$('tpX').onclick = $('tpCancel').onclick = () => closeModal('tpModal');
$('tpForm').onsubmit = e => {
  e.preventDefault();
  const name = $('t_name').value.trim(), tb = TPL_TABLE[kind], err = m => { $('tpMsg').textContent = m; };
  if (!name) { markInvalid($('t_name')); return err('اسم القالب مطلوب'); }
  if (DB.get(tb).some(t => t.name === name && String(t.id) !== String(editing) && String(t.doctor ?? '') === String(editing ? (DB.find(tb, editing).doctor ?? '') : (OWN ?? '')))) return err('يوجد قالب بنفس الاسم');
  let data;
  if (kind === 'dx') {
    const g = id => $(id).value.trim(); if (!g('t_diagnosis')) { markInvalid($('t_diagnosis')); return err('التشخيص مطلوب'); }
    data = { name, complaint: g('t_complaint'), history: g('t_history'), diagnosis: g('t_diagnosis'), notes: g('t_notes'), followDays: Math.max(0, Number($('t_follow').value) || 0) };
  } else {
    if (!rows.length || rows.some(r => !r.name)) return err('أضف دواءً واحداً على الأقل واختر الدواء لكل سطر');
    if (rows.some(r => !(Number(r.days) >= 1) || !(Number(r.units) > 0))) return err('تحقق من الجرعة والمدة');
    data = { name, items: rows.map(r => ({ name: r.name, strength: r.strength, units: Number(r.units), freq: r.freq, days: Number(r.days), note: r.note || '' })) };
  }
  if (editing) DB.update(tb, editing, data); else DB.insert(tb, Object.assign({ doctor: OWN != null ? Number(OWN) : null }, data));
  closeModal('tpModal'); render(); toast('تم حفظ القالب', 'ok');
};

$('tpTabs').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; document.querySelectorAll('#tpTabs button').forEach(x => x.classList.toggle('on', x === b)); render(); };
$('tpQ').oninput = e => { q = e.target.value; render(); };
function setScope(s) {
  scope = s;
  if ($('tpScope')) document.querySelectorAll('#tpScope button').forEach(x => x.classList.toggle('on', x.dataset.s === s));
  if ($('tpAdd')) $('tpAdd').hidden = OWN != null && s === 'lib';   // الطبيب لا ينشئ في المكتبة: ينسخ منها إلى قوالبه
  render();
}
if ($('tpScope')) $('tpScope').onclick = e => { const b = e.target.closest('[data-s]'); if (b) setScope(b.dataset.s); };
if ($('tpAdd')) $('tpAdd').onclick = () => openForm(null);
$('tpRows').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const tb = TPL_TABLE[kind];
  if (b.dataset.e) openForm(DB.find(tb, b.dataset.e));
  if (b.dataset.c) { const t = DB.find(tb, b.dataset.c); const copy = JSON.parse(JSON.stringify(t)); delete copy.id; copy.doctor = Number(OWN); copy.name = TPL.copyName(kind, t.name, OWN);
    const n = DB.insert(tb, copy); setScope('mine'); toast('نُسخ القالب إلى قوالبك', 'ok'); openForm(n); }
  if (b.dataset.d) { const rec = DB.find(tb, b.dataset.d); DB.remove(tb, rec.id); render();
    toast('حُذف القالب', 'ok', { action: 'تراجع', ms: 6000, onAction: () => { DB.insert(tb, rec); DB.set(tb, DB.get(tb).sort((a, b) => a.id - b.id)); render(); toast('تمت الاستعادة', 'ok'); } }); }
};
render();
