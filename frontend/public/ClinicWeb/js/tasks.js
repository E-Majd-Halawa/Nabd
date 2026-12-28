buildLayout('tasks.html', 'مهامي وملاحظاتي');
/* لوحة مهام وملاحظات خاصة بكل طبيب (doctasks / docnotes). لا يراها أحد غيره. */
const OWN = ownDoctor();
if (OWN == null) { $('content').innerHTML = stateBlock('lock', 'خاصة بالأطباء', 'لكل طبيب لوحته الخاصة', `<a class="btn btn-primary" href="${homeFor(me().role)}">رجوع</a>`); throw new Error('HALT'); }
const PAT = new URLSearchParams(location.search).get('patient');
const COLORS = ['yellow', 'blue', 'green', 'pink', 'gray'];
const COLOR_TXT = { yellow: 'أصفر', blue: 'أزرق', green: 'أخضر', pink: 'وردي', gray: 'رمادي' };
const PRIO = { 'عاجل': ['red', 0], 'مهم': ['orange', 1], 'عادي': ['', 2] };
let flt = 'open', nq = '', pf = PAT || '', nColor = 'yellow', editTk = null, editNt = null, modalColor = 'yellow';

const mine = t => DB.get(t).filter(r => String(r.doctor) === OWN);
const pname = id => id ? nameOf('patients', id) : '';
const pats = () => scopedPatients();
const patOpts = sel => '<option value="">— بدون مريض —</option>' + pats().map(p => `<option value="${esc(p.id)}" ${String(p.id) === String(sel) ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
const ymdOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

$('content').innerHTML = `
  <div class="stats" id="tkStats"></div>
  <div id="tkPf"></div>
  <div class="wb-grid">
    <section class="card wb-col" aria-label="المهام">
      <h3>${icon('check')} المهام</h3>
      <form class="tk-add" id="tkForm" autocomplete="off">
        <input class="form-control tk-title" id="tkTitle" placeholder="مهمة جديدة… (مثال: الاتصال بنتيجة المختبر)" maxlength="140" required>
        <input class="form-control" id="tkDue" type="date" title="الاستحقاق">
        <select class="form-control" id="tkPrio" title="الأولوية">${Object.keys(PRIO).map(p => `<option>${p}</option>`).join('')}</select>
        <select class="form-control tk-pat" id="tkPat" title="المريض (اختياري)"></select>
        <button class="btn btn-primary" type="submit">${icon('plus')} إضافة</button>
      </form>
      <div class="seg wb-seg" id="tkSeg" role="tablist"></div>
      <ul class="tk-list" id="tkList"></ul>
    </section>
    <section class="card wb-col" aria-label="الملاحظات">
      <h3>${icon('file-text')} الملاحظات</h3>
      <div class="nt-add">
        <textarea class="form-control" id="ntBody" rows="3" placeholder="ملاحظة سريعة… (Ctrl+Enter للحفظ)"></textarea>
        <div class="nt-row"><div class="nt-colors" id="ntColors"></div><span class="grow"></span><button class="btn btn-primary" id="ntAdd" type="button">${icon('plus')} حفظ الملاحظة</button></div>
      </div>
      <input class="form-control" id="ntQ" placeholder="بحث في الملاحظات..." style="margin:12px 0">
      <div class="nt-grid" id="ntGrid"></div>
    </section>
  </div>
  <div class="modal" id="tkModal"><div class="modal-box"><div class="modal-head"><h3>تعديل المهمة</h3><button class="x" type="button" data-close="tkModal" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <form id="tkEdit"><div class="form-grid" style="grid-template-columns:1fr 1fr">
      <div class="form-group" style="grid-column:1/-1"><label for="eTkTitle">العنوان <span class="req">*</span></label><input class="form-control" id="eTkTitle" maxlength="140"></div>
      <div class="form-group"><label for="eTkDue">الاستحقاق</label><input class="form-control" id="eTkDue" type="date"></div>
      <div class="form-group"><label for="eTkPrio">الأولوية</label><select class="form-control" id="eTkPrio">${Object.keys(PRIO).map(p => `<option>${p}</option>`).join('')}</select></div>
      <div class="form-group" style="grid-column:1/-1"><label for="eTkPat">المريض</label><select class="form-control" id="eTkPat"></select></div>
      <div class="form-group" style="grid-column:1/-1"><label for="eTkNote">تفاصيل</label><textarea class="form-control" id="eTkNote" rows="3"></textarea></div></div>
      <div class="modal-foot"><button class="btn btn-success" type="submit">حفظ</button><button class="btn btn-danger" type="button" data-close="tkModal">إغلاق</button></div></form></div></div>
  <div class="modal" id="ntModal"><div class="modal-box"><div class="modal-head"><h3>تعديل الملاحظة</h3><button class="x" type="button" data-close="ntModal" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <form id="ntEdit"><div class="form-grid" style="grid-template-columns:1fr">
      <div class="form-group"><label for="eNtTitle">العنوان (اختياري)</label><input class="form-control" id="eNtTitle" maxlength="80"></div>
      <div class="form-group"><label for="eNtBody">النص <span class="req">*</span></label><textarea class="form-control" id="eNtBody" rows="6"></textarea></div>
      <div class="form-group"><label for="eNtPat">المريض</label><select class="form-control" id="eNtPat"></select></div>
      <div class="form-group"><label>اللون</label><div class="nt-colors" id="eNtColors"></div></div></div>
      <div class="modal-foot"><button class="btn btn-success" type="submit">حفظ</button><button class="btn btn-danger" type="button" data-close="ntModal">إغلاق</button></div></form></div></div>`;

const dots = (id, cur) => COLORS.map(c => `<button type="button" class="nt-dot c-${c}${c === cur ? ' on' : ''}" data-color="${c}" title="${COLOR_TXT[c]}" aria-label="${COLOR_TXT[c]}" aria-pressed="${c === cur}"></button>`).join('');
$('tkPat').innerHTML = patOpts(PAT); combobox($('tkPat'), { refill: () => { $('tkPat').innerHTML = patOpts(''); } });
if (PAT) { $('tkPat').value = PAT; $('tkPat')._combo && $('tkPat')._combo.sync && $('tkPat')._combo.sync(); }
$('ntColors').innerHTML = dots('ntColors', nColor);

/* ---------- المهام ---------- */
const todayS = () => today();
const isOver = t => !t.done && t.due && t.due < todayS();
const isToday = t => !t.done && t.due === todayS();
function taskList() {
  const all = mine('doctasks').filter(t => !pf || String(t.patient) === String(pf));
  const F = { open: t => !t.done, today: t => isToday(t) || isOver(t), over: isOver, done: t => t.done, all: () => true };
  const cnt = k => all.filter(F[k]).length;
  $('tkSeg').innerHTML = [['open', 'مفتوحة'], ['today', 'اليوم وما قبله'], ['over', 'متأخرة'], ['done', 'منجزة'], ['all', 'الكل']]
    .map(([k, l]) => `<button type="button" data-f="${k}" class="${flt === k ? 'on' : ''}">${l} <span class="tab-n">${cnt(k) || ''}</span></button>`).join('');
  const rows = all.filter(F[flt]).sort((a, b) => (a.done - b.done) || ((a.due || '9999').localeCompare(b.due || '9999')) || (PRIO[a.priority][1] - PRIO[b.priority][1]) || (b.id - a.id));
  $('tkList').innerHTML = rows.length ? rows.map(t => {
    const due = t.due ? `<span class="badge ${isOver(t) ? 'red' : isToday(t) ? 'blue' : ''}">${icon('calendar', 12)} ${isOver(t) ? 'متأخرة · ' : isToday(t) ? 'اليوم' : ''}${isToday(t) ? '' : esc(t.due)}</span>` : '';
    return `<li class="tk-item${t.done ? ' done' : ''}${isOver(t) ? ' over' : ''}" data-id="${t.id}">
      <button type="button" class="tk-check" data-toggle="${t.id}" role="checkbox" aria-checked="${!!t.done}" aria-label="${t.done ? 'إعادة فتح' : 'إنجاز'}">${t.done ? icon('check', 16) : ''}</button>
      <div class="tk-body"><div class="tk-t">${esc(t.title)}</div>${t.note ? `<div class="tk-n">${esc(t.note)}</div>` : ''}
        <div class="tk-m">${t.priority !== 'عادي' ? `<span class="badge ${PRIO[t.priority][0]}">${esc(t.priority)}</span>` : ''}${due}${t.patient ? `<a class="badge blue" href="timeline.html?id=${esc(t.patient)}">${icon('user', 12)} ${esc(pname(t.patient))}</a>` : ''}</div></div>
      <div class="tk-a"><button class="btn btn-gray btn-sm" data-edit="${t.id}" aria-label="تعديل">${icon('edit', 14)}</button><button class="btn btn-danger btn-sm" data-del="${t.id}" aria-label="حذف">${icon('trash', 14)}</button></div></li>`;
  }).join('') : `<li class="np-empty">${flt === 'done' ? 'لا مهام منجزة بعد' : 'لا توجد مهام هنا 🎉'}</li>`;
}

/* ---------- الملاحظات ---------- */
function noteGrid() {
  const rows = mine('docnotes').filter(n => (!pf || String(n.patient) === String(pf)) && (!nq || norm(n.title + ' ' + n.body + ' ' + pname(n.patient)).includes(norm(nq))))
    .sort((a, b) => (!!b.pinned - !!a.pinned) || String(b.updated).localeCompare(String(a.updated)));
  $('ntGrid').innerHTML = rows.length ? rows.map(n => `<article class="nt c-${esc(n.color)}${n.pinned ? ' pin' : ''}" data-id="${n.id}">
    <div class="nt-h"><b>${esc(n.title || '')}</b><span class="grow"></span>
      <button type="button" class="nt-i" data-pin="${n.id}" title="${n.pinned ? 'إلغاء التثبيت' : 'تثبيت'}" aria-pressed="${!!n.pinned}">${icon('shield', 15)}</button>
      <button type="button" class="nt-i" data-nedit="${n.id}" title="تعديل">${icon('edit', 15)}</button>
      <button type="button" class="nt-i" data-ndel="${n.id}" title="حذف">${icon('trash', 15)}</button></div>
    <div class="nt-b">${esc(n.body)}</div>
    <div class="nt-f">${n.patient ? `<a href="timeline.html?id=${esc(n.patient)}">${icon('user', 12)} ${esc(pname(n.patient))}</a>` : '<span></span>'}<span>${esc(timeText(n.updated))} · ${esc(String(n.updated).slice(0, 10))}</span></div></article>`).join('')
    : '<div class="np-empty">لا توجد ملاحظات</div>';
}

function stats() {
  const all = mine('doctasks'), open = all.filter(t => !t.done);
  $('tkStats').innerHTML = [['مهام مفتوحة', open.length, 'list'], ['مستحقة اليوم', all.filter(isToday).length, 'clock'], ['متأخرة', all.filter(isOver).length, 'alert'], ['ملاحظات', mine('docnotes').length, 'file-text']]
    .map(c => `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`).join('');
  $('tkPf').innerHTML = pf ? `<div class="alert-box warn" style="margin:0 0 14px">${icon('user')}<div>عرض مهام وملاحظات المريض: <b>${esc(pname(pf))}</b> <button class="btn btn-gray btn-sm" id="pfClear" type="button">${icon('x', 12)} عرض الكل</button></div></div>` : '';
}
function render() { stats(); taskList(); noteGrid(); hydrateIcons(); }

/* ---------- أحداث ---------- */
$('tkForm').onsubmit = e => {
  e.preventDefault(); const title = $('tkTitle').value.trim(); if (!title) return markInvalid($('tkTitle'));
  DB.insert('doctasks', { doctor: Number(OWN), title, note: '', due: $('tkDue').value, priority: $('tkPrio').value, patient: $('tkPat').value || '', done: false, created: nowIso() });
  $('tkTitle').value = ''; $('tkDue').value = ''; $('tkPrio').value = 'عادي'; render(); $('tkTitle').focus(); toast('أُضيفت المهمة', 'ok');
};
$('tkSeg').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { flt = b.dataset.f; taskList(); hydrateIcons($('tkList')); } };
$('tkList').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.toggle) { const t = DB.find('doctasks', b.dataset.toggle); DB.update('doctasks', t.id, { done: !t.done, doneAt: t.done ? null : nowIso() }); render(); if (!t.done) toast('أُنجزت المهمة', 'ok', { action: 'تراجع', ms: 4000, onAction: () => { DB.update('doctasks', t.id, { done: false, doneAt: null }); render(); } }); }
  if (b.dataset.edit) { const t = DB.find('doctasks', b.dataset.edit); editTk = t.id; $('eTkTitle').value = t.title; $('eTkDue').value = t.due || ''; $('eTkPrio').value = t.priority; $('eTkNote').value = t.note || ''; $('eTkPat').innerHTML = patOpts(t.patient); openModal('tkModal'); }
  if (b.dataset.del) { const rec = DB.find('doctasks', b.dataset.del); DB.remove('doctasks', rec.id); render();
    toast('حُذفت المهمة', 'ok', { action: 'تراجع', ms: 6000, onAction: () => { DB.insert('doctasks', rec); render(); } }); }
};
$('tkEdit').onsubmit = e => { e.preventDefault(); const title = $('eTkTitle').value.trim(); if (!title) return markInvalid($('eTkTitle'));
  DB.update('doctasks', editTk, { title, due: $('eTkDue').value, priority: $('eTkPrio').value, note: $('eTkNote').value.trim(), patient: $('eTkPat').value || '' }); closeModal('tkModal'); render(); toast('تم الحفظ', 'ok'); };

$('ntColors').onclick = e => { const b = e.target.closest('[data-color]'); if (b) { nColor = b.dataset.color; $('ntColors').innerHTML = dots('ntColors', nColor); } };
function addNote() {
  const body = $('ntBody').value.trim(); if (!body) { toast('اكتب نص الملاحظة', 'err'); return markInvalid($('ntBody')); }
  const iso = nowIso(); DB.insert('docnotes', { doctor: Number(OWN), title: '', body, color: nColor, pinned: false, patient: pf || '', created: iso, updated: iso });
  $('ntBody').value = ''; render(); toast('حُفظت الملاحظة', 'ok');
}
$('ntAdd').onclick = addNote;
$('ntBody').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addNote(); } };
$('ntQ').oninput = e => { nq = e.target.value; noteGrid(); hydrateIcons($('ntGrid')); };
$('ntGrid').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pin) { const n = DB.find('docnotes', b.dataset.pin); DB.update('docnotes', n.id, { pinned: !n.pinned }); render(); }
  if (b.dataset.nedit) { const n = DB.find('docnotes', b.dataset.nedit); editNt = n.id; modalColor = n.color; $('eNtTitle').value = n.title || ''; $('eNtBody').value = n.body; $('eNtPat').innerHTML = patOpts(n.patient); $('eNtColors').innerHTML = dots('eNtColors', modalColor); openModal('ntModal'); }
  if (b.dataset.ndel) { const rec = DB.find('docnotes', b.dataset.ndel); DB.remove('docnotes', rec.id); render();
    toast('حُذفت الملاحظة', 'ok', { action: 'تراجع', ms: 6000, onAction: () => { DB.insert('docnotes', rec); render(); } }); }
};
$('eNtColors').onclick = e => { const b = e.target.closest('[data-color]'); if (b) { modalColor = b.dataset.color; $('eNtColors').innerHTML = dots('eNtColors', modalColor); } };
$('ntEdit').onsubmit = e => { e.preventDefault(); const body = $('eNtBody').value.trim(); if (!body) return markInvalid($('eNtBody'));
  DB.update('docnotes', editNt, { title: $('eNtTitle').value.trim(), body, patient: $('eNtPat').value || '', color: modalColor, updated: nowIso() }); closeModal('ntModal'); render(); toast('تم الحفظ', 'ok'); };
document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) closeModal(c.dataset.close); if (e.target.closest('#pfClear')) { pf = ''; history.replaceState(null, '', 'tasks.html'); render(); } });
addEventListener('storage', () => { if (!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) render(); });
render();
if (PAT) $('tkTitle').focus();
