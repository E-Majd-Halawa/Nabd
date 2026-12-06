buildLayout('appointments.html', 'المواعيد');
// In server mode the backend owns appointment lifecycle; hard-delete is not
// exposed, so the delete buttons are hidden (status changes remain available).
const SERVER_MODE = typeof NabdAPI !== "undefined" && NabdAPI.isServer();

/* ---------- الصلاحيات: الاستقبال يحجز، الطبيب يرى مواعيده ويغيّر حالتها فقط ---------- */
const W = can('appointments.write'), S = can('appointments.status'), OWN = ownDoctor();
const listAppts = () => scopedAppointments();
if (OWN != null) document.querySelector('.page-title').textContent = 'مواعيدي';
if (!W) $('aPat').closest('.card').hidden = true;                       // لا نموذج حجز
$('cal').classList.toggle('ro', !W);

/* ---------- النموذج (مع Combobox للمريض والطبيب) ---------- */
// الاستقبال يحدد الطبيب: يختار التخصص المناسب لحالة المريض ثم الطبيب (القائمة تُصفّى حسب التخصص)
const fillPat = () => fillPatients($('aPat'), '-- اختر المريض --');
const fillSpec = () => fillSelect($('aSpec'), 'specialties', { placeholder: '-- كل التخصصات --' });
const fillDoc = () => fillDoctors($('aDoc'), { placeholder: '-- اختر الطبيب --', activeOnly: true, specialty: $('aSpec').value });
fillPat(); fillSpec(); fillDoc();
combobox($('aPat'), { refill: fillPat });
const paintPatBadges = () => { $('aPatBadges').innerHTML = $('aPat').value ? patientBadger()($('aPat').value) : ''; };   // شارات المريض المختار
$('aPat').addEventListener('change', paintPatBadges); $('aPat').addEventListener('combosync', paintPatBadges);
combobox($('aDoc'), { refill: fillDoc });
$('aSpec').onchange = () => {                       // تغيير التخصص: أعد بناء الأطباء، وأبقِ الطبيب المختار إن كان من نفس التخصص
  const keep = $('aDoc').value; fillDoc();
  $('aDoc').value = [...$('aDoc').options].some(o => o.value === keep) ? keep : '';
};
$('aDoc').onchange = () => {                        // اختيار الطبيب مباشرة يضبط التخصص تلقائياً
  const d = DB.find('doctors', $('aDoc').value);
  if (d && d.specialty && String($('aSpec').value) !== String(d.specialty)) $('aSpec').value = d.specialty;
};
$('aId').value = DB.nextId('appointments');
$('aDate').value = today();

const STATUS = { 'محجوز': ['blue', 'booked'], 'تم الحضور': ['green', 'done'], 'ملغي': ['red', 'cancel'], [APPT_NOSHOW]: ['orange', 'noshow'] };
const DOC_COLORS = ['#2c6fbb', '#8b5cf6', '#0d9488', '#d97706', '#db2777', '#4f46e5'];
const docColor = id => DOC_COLORS[Math.max(0, DB.get('doctors').findIndex(d => String(d.id) === String(id))) % DOC_COLORS.length];

/* ---------- أدوات التاريخ (الأسبوع يبدأ السبت) ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStartOf = d => addDays(d, -((d.getDay() + 1) % 7));
const fmt = (d, o) => d.toLocaleDateString('ar-EG-u-nu-latn', o);
let weekStart = weekStartOf(new Date());
let dayCur = new Date();

/* ---------- العرض: أسبوعي / قائمة ---------- */
const narrow = matchMedia('(max-width:700px)');
const CAN_WL = W || (OWN == null && can('appointments'));   // الاستقبال يدير، المدير يطّلع فقط، الطبيب لا يرى القائمة
if (!CAN_WL) { $('waitTab').hidden = true; $('nsTab').hidden = true; $('fuTab').hidden = true; $('rmTab').hidden = true; }
const VIEWS = ['day', 'week', 'month', 'list'].concat(CAN_WL ? ['wait', 'noshow', 'followup', 'remind'] : []);
let view = narrow.matches ? 'day' : 'week';           // الجوال: عرض يومي افتراضياً
try { view = localStorage.getItem('clinic_appt_view') || view; } catch (e) { }
if (view === 'day' && !narrow.matches && !localStorage.getItem('clinic_appt_view')) view = 'week';
if (!VIEWS.includes(view)) view = 'week';
if (location.hash === '#waitlist' && CAN_WL) view = 'wait';
if (location.hash === '#noshow' && CAN_WL) view = 'noshow';
if (location.hash === '#followup' && CAN_WL) view = 'followup';
if (location.hash === '#remind' && CAN_WL) view = 'remind';
function setView(v) {
  view = v; try { localStorage.setItem('clinic_appt_view', v); } catch (e) { }
  $('calCard').hidden = v !== 'week'; $('listCard').hidden = v !== 'list'; $('dayCard').hidden = v !== 'day';
  $('monCard').hidden = v !== 'month'; $('waitCard').hidden = v !== 'wait'; $('nsCard').hidden = v !== 'noshow'; $('fuCard').hidden = v !== 'followup'; $('rmCard').hidden = v !== 'remind';
  document.querySelectorAll('.seg button').forEach(b => { const on = b.dataset.view === v; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  closePop();
}
document.querySelectorAll('.seg button').forEach(b => b.onclick = () => setView(b.dataset.view));

/* ---------- الحفظ ---------- */
$('saveBtn').onclick = () => {
  if (!W) return;
  const msg = $('msg'); msg.className = 'msg err';
  const fail = (t, el) => { msg.textContent = t; markInvalid(el); };
  if (!$('aPat').value) return fail('اختر المريض', $('aPat'));
  if (!$('aDoc').value) return fail('اختر الطبيب المناسب لحالة المريض (حسب التخصص)', $('aDoc'));
  if (!$('aDate').value) return fail('أدخل تاريخ الحجز', $('aDate'));
  if (!$('aTime').value) return fail('أدخل وقت الحجز', $('aTime'));
  $('seqBar').hidden = true;
  busyBtn($('saveBtn'), () => {
    const id = Number($('aId').value);
    const rec = {
      id, patient: Number($('aPat').value), doctor: Number($('aDoc').value),
      date: $('aDate').value, time: $('aTime').value, status: $('aSt').value, source: 'reception'
    };
    const clash = hasClash(rec);
    DB.insert('appointments', rec);
    // In server mode PostgreSQL assigns the id; use it for links/render so the
    // printed slip and the highlighted row point at the persisted record.
    const savedId = rec.id != null ? rec.id : id;
    linkRebook(rec); linkFollow(rec); seqDone(rec);
    msg.className = 'msg ok'; msg.textContent = 'تم الحفظ';
    toast(clash ? 'تم الحجز — تنبيه: للطبيب موعد آخر في الوقت نفسه' : 'تم حجز الموعد', clash ? 'err' : 'ok', { action: 'طباعة الورقة', ms: 8000, onAction: () => { location.href = 'apptslip.html?id=' + savedId; } });
    $('aId').value = DB.nextId('appointments'); $('aTime').value = '';
    $('aSpec').value = ''; fillDoc(); $('aDoc').value = '';          // الحجز التالي: اختيار جديد للتخصص والطبيب
    weekStart = weekStartOf(parseYmd(rec.date)); dayCur = parseYmd(rec.date);   // اعرض أسبوع/يوم الموعد الجديد
    tv.focusId(savedId); render(); flashRow($('rows'), savedId); flashChip(savedId);
  });
};

/* ---------- تعارض: نفس الطبيب بنفس اليوم والوقت ---------- */
function hasClash(a) {
  return DB.get('appointments').some(b => String(b.id) !== String(a.id) && !apptInactive(b.status) && !apptInactive(a.status) &&
    String(b.doctor) === String(a.doctor) && b.date === a.date && b.time === a.time);
}

/* ---------- القائمة (ترتيب + ترقيم) ---------- */
const tv = tableView({
  table: document.querySelector('#listCard table'), onChange: () => renderList(),
  keys: ['id', 'patient', 'doctor', 'dt', 'time', 'status', null],
  get: { id: r => Number(r.id), patient: r => nameOf('patients', r.patient), doctor: r => nameOf('doctors', r.doctor), dt: r => r.date + ' ' + r.time, time: r => r.time }
});
function renderList() {
  const all = listAppts().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const rows = tv.process(all);
  const badgesOf = patientBadger(), liveNow = a => a.date >= today() && !apptInactive(a.status);   // الشارات للمواعيد القادمة/اليوم فقط
  $('rows').innerHTML = rows.length ? rows.map(a =>
    `<tr><td>${a.id}</td><td>${esc(nameOf('patients', a.patient))}${liveNow(a) ? badgesOf(a.patient) : ''}${onlineTag(a)}</td><td>${esc(nameOf('doctors', a.doctor))}${specName(DB.find('doctors', a.doctor)) ? `<div class="muted">${esc(specName(DB.find('doctors', a.doctor)))}</div>` : ''}</td>
     <td>${esc(a.date)}</td><td>${esc(a.time)}</td><td><span class="badge ${(STATUS[a.status] || ['blue'])[0]}">${esc(a.status)}</span></td>
     <td>${S ? `<button class="btn btn-success btn-sm" data-ok="${a.id}">حضر</button>
         ${a.status === 'محجوز' && apptPassed(a) ? `<button class="btn btn-gray btn-sm" data-ns="${a.id}">لم يحضر</button>` : ''}
         <button class="btn btn-warn btn-sm" data-cancel="${a.id}">إلغاء</button>` : ''}
         ${a.status !== 'ملغي' ? `<a class="btn btn-gray btn-sm" href="apptslip.html?id=${a.id}" title="طباعة ورقة الموعد">${icon('printer', 14)}</a>` : ''}
         ${a.status === 'تم الحضور' ? `<a class="btn btn-gray btn-sm" href="apptslip.html?id=${a.id}&ticket=1" title="إعادة طباعة تذكرة الدور">${icon('receipt', 14)}</a>` : ''}
         ${W && !SERVER_MODE ? `<button class="btn btn-danger btn-sm" data-del="${a.id}">حذف</button>` : ''}</td></tr>`).join('')
    : (W ? emptyRow(7, 'calendar', 'لا توجد مواعيد', 'احجز أول موعد من النموذج أعلاه', 'احجز موعداً', 'aPat')
         : emptyRow(7, 'calendar', 'لا توجد مواعيد', '', '', ''));
}
$('rows').onclick = e => {
  const d = e.target.closest('button') ? e.target.closest('button').dataset : {};
  if (d.ok && S) { setStatus(d.ok, 'تم الحضور'); flashRow($('rows'), d.ok); }
  if (d.cancel && S) { setStatus(d.cancel, 'ملغي'); flashRow($('rows'), d.cancel); }
  if (d.ns && S) { markNoShow(d.ns); flashRow($('rows'), d.ns); }
  if (d.del && W) remove(d.del, e.target);
};
function setStatus(id, status) {
  const a = DB.find('appointments', id), was = a && a.status;
  if (a && status === 'تم الحضور' && was !== status && refuseCheckIn(a)) return;   // حجز أونلاين لم يكتمل تسجيله
  DB.update('appointments', id, status === 'تم الحضور' && was !== status ? { status, arrivedAt: new Date().toISOString() } : { status }); render();   // arrivedAt: لحساب مدة الانتظار
  if (a && status === 'ملغي' && was !== status) offerFreedSlot(a);
  if (a && status === 'تم الحضور' && was !== status) printQueueTicket(a);   // تذكرة الدور (الرقم + الطبيب)
  if (a && status === 'تم الحضور' && was !== status && me().role !== 'doctor')
    notifyDoctor(a.doctor, { type: 'arrive', text: 'وصل المريض ' + nameOf('patients', a.patient) + ' (موعد ' + a.time + ')', link: 'myday.html' });
}
function remove(id, btn) { deleteWithUndo({ btn, table: 'appointments', id, render, view: tv, tbody: $('rows') }); }

/* ---------- التقويم الأسبوعي ---------- */
fillDoctors($('calDoc'), { placeholder: 'كل الأطباء' });
if (OWN != null) { $('calDoc').value = OWN; $('calDoc').disabled = true; }   // الطبيب مقيّد بنفسه
fillDoctors($('dayDoc'), { placeholder: 'كل الأطباء' });
if (OWN != null) { $('dayDoc').value = OWN; $('dayDoc').disabled = true; }
$('calDoc').onchange = () => { $('dayDoc').value = $('calDoc').value; render(); };
$('dayDoc').onchange = () => { $('calDoc').value = $('dayDoc').value; render(); };
if (!W) document.querySelector('.lg-hint').textContent = 'انقر الموعد للتفاصيل';
$('prevW').onclick = () => { weekStart = addDays(weekStart, -7); renderCal(); };
$('nextW').onclick = () => { weekStart = addDays(weekStart, 7); renderCal(); };
$('todayW').onclick = () => { weekStart = weekStartOf(new Date()); renderCal(); };

/* ---------- العرض اليومي (للجوال): قائمة ساعات عمودية ---------- */
$('prevD').onclick = () => { dayCur = addDays(dayCur, -1); renderDay(); };
$('nextD').onclick = () => { dayCur = addDays(dayCur, 1); renderDay(); };
$('todayD').onclick = () => { dayCur = new Date(); renderDay(); };
function renderDay() {
  const s = ymd(dayCur), docF = $('dayDoc').value;
  const apps = listAppts().filter(a => a.date === s && (!docF || String(a.doctor) === docF)).sort((a, b) => a.time.localeCompare(b.time));
  const n = apps.filter(a => a.status !== 'ملغي').length;
  $('dayLabel').innerHTML = `<strong>${fmt(dayCur, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>${s === today() ? ' <span class="badge blue">اليوم</span>' : ''}<small>${n ? n + ' موعد' : 'لا مواعيد'}</small>`;
  let h0 = 8, h1 = 19;
  apps.forEach(a => { const h = parseInt(a.time, 10); if (!isNaN(h)) { h0 = Math.min(h0, h); h1 = Math.max(h1, h); } });
  const clash = new Set(); apps.forEach(a => { if (hasClash(a)) clash.add(String(a.id)); });
  let html = '';
  for (let h = h0; h <= h1; h++) {
    const here = apps.filter(a => parseInt(a.time, 10) === h);
    html += `<div class="dslot${here.length ? ' has' : ''}" data-date="${s}" data-hour="${h}"><span class="dt">${pad(h)}:00</span><div class="dl">` +
      (here.length ? here.map(a => {
        const st = (STATUS[a.status] || ['blue', 'booked'])[1], pn = nameOf('patients', a.patient), dn = doctorLabel(DB.find('doctors', a.doctor));
        return `<button type="button" class="dchip st-${st}${clash.has(String(a.id)) ? ' clash' : ''}" data-id="${a.id}" style="--dc:${docColor(a.doctor)}">
          <span class="ct">${esc(a.time)}</span><span class="cn">${esc(pn)}</span><span class="cd">${esc(dn)}</span>${clash.has(String(a.id)) ? icon('alert') : ''}</button>`;
      }).join('') : (W ? `<button type="button" class="dfree" aria-label="حجز ${pad(h)}:00">${icon('plus')} <span>متاح</span></button>` : '<span class="dnone">—</span>')) + '</div></div>';
  }
  $('day').innerHTML = html;
  hydrateIcons($('day'));
}
$('day').addEventListener('click', e => {
  const chip = e.target.closest('.dchip');
  if (chip) return openPop(chip);
  const slot = e.target.closest('.dslot'); if (!slot || !W || !e.target.closest('.dfree')) return;
  $('aDate').value = slot.dataset.date; $('aTime').value = pad(slot.dataset.hour) + ':00';
  const form = $('aPat').closest('.card');
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  form.classList.remove('glow'); void form.offsetWidth; form.classList.add('glow');
  setTimeout(() => $('aPat')._comboInput.focus(), 350);
});
// السحب الأفقي بين الأيام على الجوال
(() => { let x0 = null; const d = $('day');
  d.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  d.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 70) { const rtl = getComputedStyle(document.documentElement).direction === 'rtl'; dayCur = addDays(dayCur, (rtl ? dx > 0 : dx < 0) ? 1 : -1); renderDay(); } }, { passive: true }); })();

function renderCal() {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const from = ymd(days[0]), to = ymd(days[6]), todayS = today();
  const docF = $('calDoc').value;
  const apps = listAppts().filter(a => a.date >= from && a.date <= to && (!docF || String(a.doctor) === docF));
  $('weekLabel').textContent = fmt(days[0], { day: 'numeric', month: 'long' }) + ' – ' + fmt(days[6], { day: 'numeric', month: 'long', year: 'numeric' });

  // ساعات العرض: 8–19 افتراضياً وتتوسع لتشمل أي موعد
  let h0 = 8, h1 = 19;
  apps.forEach(a => { const h = parseInt(a.time, 10); if (!isNaN(h)) { h0 = Math.min(h0, h); h1 = Math.max(h1, h); } });

  const clashIds = new Set();
  apps.forEach(a => { if (hasClash(a)) clashIds.add(String(a.id)); });

  let html = '<div class="c-corner"></div>' + days.map(d => {
    const s = ymd(d), n = apps.filter(a => a.date === s && a.status !== 'ملغي').length;
    return `<div class="dh${s === todayS ? ' today' : ''}"><span class="dn">${fmt(d, { weekday: 'long' })}</span><span class="dd">${fmt(d, { day: 'numeric', month: 'numeric' })}</span><span class="dc">${n ? n + ' موعد' : '—'}</span></div>`;
  }).join('');
  for (let h = h0; h <= h1; h++) {
    html += `<div class="th">${pad(h)}:00</div>`;
    days.forEach(d => {
      const s = ymd(d);
      const here = apps.filter(a => a.date === s && parseInt(a.time, 10) === h).sort((a, b) => a.time.localeCompare(b.time));
      html += `<div class="cell${s === todayS ? ' today' : ''}" data-date="${s}" data-hour="${h}" role="gridcell" tabindex="-1" aria-label="${s} ${pad(h)}:00">` + here.map(a => {
        const st = (STATUS[a.status] || ['blue', 'booked'])[1], clash = clashIds.has(String(a.id));
        const pn = nameOf('patients', a.patient), dn = doctorLabel(DB.find('doctors', a.doctor));
        return `<div class="chip st-${st}${clash ? ' clash' : ''}" draggable="${W}" tabindex="0" role="button" data-id="${a.id}" style="--dc:${docColor(a.doctor)}"
          title="${esc(pn)} · ${esc(dn)} · ${esc(a.time)}${clash ? ' — تعارض' : ''}"><span class="ct">${esc(a.time)}</span><span class="cn">${esc(pn)}</span>${clash ? icon('alert') : ''}</div>`;
      }).join('') + '</div>';
    });
  }
  const hadFocus = $('cal').contains(document.activeElement);
  $('cal').innerHTML = html;
  // roving tabindex: خانة واحدة فقط في ترتيب Tab، والأسهم تتنقل بين الباقي
  const want = $('cal').querySelector(`.cell[data-date="${kbPos.d}"][data-hour="${kbPos.h}"]`)
    || $('cal').querySelector('.cell.today') || $('cal').querySelector('.cell');
  if (want) { want.tabIndex = 0; if (hadFocus) want.focus(); }
}
const kbPos = { d: '', h: '' };
function cellAt(dayIdx, hour) {
  const cs = [...$('cal').querySelectorAll('.cell')]; if (!cs.length) return null;
  const dates = [...new Set(cs.map(c => c.dataset.date))], hrs = [...new Set(cs.map(c => +c.dataset.hour))];
  dayIdx = Math.min(Math.max(dayIdx, 0), dates.length - 1); hour = Math.min(Math.max(hour, hrs[0]), hrs[hrs.length - 1]);
  return $('cal').querySelector(`.cell[data-date="${dates[dayIdx]}"][data-hour="${hour}"]`);
}
function focusCell(c) {
  if (!c) return;
  $('cal').querySelectorAll('.cell[tabindex="0"]').forEach(x => x.tabIndex = -1);
  c.tabIndex = 0; c.focus(); kbPos.d = c.dataset.date; kbPos.h = c.dataset.hour;
}
$('cal').addEventListener('focusin', e => { const c = e.target.closest('.cell'); if (c && e.target === c) { kbPos.d = c.dataset.date; kbPos.h = c.dataset.hour; } });
function flashChip(id) {
  const c = $('cal').querySelector(`.chip[data-id="${id}"]`);
  if (c) { c.classList.add('new'); setTimeout(() => c.classList.remove('new'), 1500); }
}

/* نقر على خانة فارغة = حجز بهذا الوقت، ونقر على موعد = تفاصيل */
$('cal').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (chip) return openPop(chip);
  const cell = e.target.closest('.cell'); if (!cell || !W) return;
  closePop();
  $('aDate').value = cell.dataset.date; $('aTime').value = pad(cell.dataset.hour) + ':00';
  const form = $('aPat').closest('.card');
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  form.classList.remove('glow'); void form.offsetWidth; form.classList.add('glow');
  setTimeout(() => $('aPat')._comboInput.focus(), 350);
});
$('cal').addEventListener('keydown', e => {
  const t = e.target, rtl = getComputedStyle(document.documentElement).direction === 'rtl';
  if ((e.key === 'Enter' || e.key === ' ') && t.classList.contains('chip')) { e.preventDefault(); return openPop(t); }
  const cell = t.classList.contains('cell') ? t : (t.classList.contains('chip') ? t.closest('.cell') : null);
  if (!cell) return;
  const dates = [...new Set([...$('cal').querySelectorAll('.cell')].map(c => c.dataset.date))];
  const di = dates.indexOf(cell.dataset.date), hr = +cell.dataset.hour;
  const step = { ArrowRight: rtl ? [-1, 0] : [1, 0], ArrowLeft: rtl ? [1, 0] : [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
  if (step) {
    e.preventDefault();
    const nd = di + step[0];
    if (nd < 0 || nd > 6) { weekStart = addDays(weekStart, nd < 0 ? -7 : 7); kbPos.d = ymd(addDays(weekStart, nd < 0 ? 6 : 0)); kbPos.h = hr; renderCal(); const c = $('cal').querySelector(`.cell[data-date="${kbPos.d}"][data-hour="${hr}"]`); focusCell(c); return; }
    return focusCell(cellAt(nd, hr + step[1]));
  }
  if (e.key === 'Home') { e.preventDefault(); focusCell(cellAt(rtl ? 6 : 0, hr)); }
  else if (e.key === 'End') { e.preventDefault(); focusCell(cellAt(rtl ? 0 : 6, hr)); }
  else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); weekStart = addDays(weekStart, e.key === 'PageUp' ? -7 : 7); renderCal(); kbPos.d = ymd(addDays(weekStart, di)); kbPos.h = hr; focusCell($('cal').querySelector(`.cell[data-date="${kbPos.d}"][data-hour="${hr}"]`)); }
  else if ((e.key === 'Enter' || e.key === ' ') && t === cell) { e.preventDefault(); cell.click(); }
});

/* سحب وإفلات لنقل الموعد (مع تراجع) */
let dragId = null;
$('cal').addEventListener('dragstart', e => {
  const chip = e.target.closest('.chip'); if (!chip) return;
  dragId = chip.dataset.id; closePop();
  e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move';
  setTimeout(() => chip.classList.add('dragging'), 0);
});
$('cal').addEventListener('dragend', () => { dragId = null; $('cal').querySelectorAll('.dragging,.over').forEach(x => x.classList.remove('dragging', 'over')); });
$('cal').addEventListener('dragenter', e => { if (dragId && e.target.closest('.cell')) e.preventDefault(); });
$('cal').addEventListener('dragover', e => { const c = e.target.closest('.cell'); if (c && dragId) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; $('cal').querySelectorAll('.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); } });
$('cal').addEventListener('drop', e => {
  const cell = e.target.closest('.cell'); if (!cell || !W) return;
  e.preventDefault();
  const id = e.dataTransfer.getData('text/plain') || dragId, a = DB.find('appointments', id);
  if (!a) return;
  const mm = ((a.time || '').split(':')[1]) || '00';
  const nd = cell.dataset.date, nt = pad(cell.dataset.hour) + ':' + mm;
  if (nd === a.date && nt === a.time) return;
  const old = { date: a.date, time: a.time };
  DB.update('appointments', id, { date: nd, time: nt }); render(); flashChip(id);
  toast('تم نقل الموعد إلى ' + nd + ' ' + nt, 'ok', { action: 'تراجع', ms: 6000, onAction: () => { DB.update('appointments', id, old); render(); flashChip(id); } });
});

/* نافذة تفاصيل الموعد */
let pop = null;
function closePop() { if (pop) { pop.remove(); pop = null; } }
function openPop(chip) {
  closePop();
  const a = DB.find('appointments', chip.dataset.id); if (!a) return;
  const [bc] = STATUS[a.status] || ['blue'];
  pop = document.createElement('div'); pop.className = 'pop'; pop.setAttribute('role', 'dialog'); pop.dataset.for = a.id;
  pop.innerHTML = `<div class="pop-t">${esc(nameOf('patients', a.patient))}</div>
    <div class="pop-r">${icon('stethoscope')} ${esc(doctorLabel(DB.find('doctors', a.doctor)))}</div>
    <div class="pop-r">${icon('calendar')} ${esc(a.date)} · ${esc(a.time)}</div>
    <div class="pop-r"><span class="badge ${bc}">${esc(a.status)}</span></div>
    ${S || W ? `<div class="pop-a">${S ? '<button class="btn btn-success btn-sm" data-a="ok">حضر</button>' + (a.status === 'محجوز' && apptPassed(a) ? '<button class="btn btn-gray btn-sm" data-a="ns">لم يحضر</button>' : '') + '<button class="btn btn-warn btn-sm" data-a="cancel">إلغاء</button>' : ''}${W && !SERVER_MODE ? '<button class="btn btn-danger btn-sm" data-a="del">حذف</button>' : ''}${apptInactive(a.status) ? '' : `<a class="btn btn-gray btn-sm" href="apptslip.html?id=${a.id}">${icon('printer', 14)} طباعة الورقة</a>`}</div>` : ''}`;
  document.body.appendChild(pop);
  const r = chip.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), innerWidth - pw - 8);
  let top = r.bottom + 8; if (top + ph > innerHeight - 8) top = Math.max(8, r.top - ph - 8);
  pop.style.left = left + 'px'; pop.style.top = top + 'px';
  pop.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const id = a.id; closePop();
    if (b.dataset.a === 'ok' && S) { setStatus(id, 'تم الحضور'); flashChip(id); }
    if (b.dataset.a === 'cancel' && S) { setStatus(id, 'ملغي'); flashChip(id); }
    if (b.dataset.a === 'ns' && S) { markNoShow(id); flashChip(id); }
    if (b.dataset.a === 'del' && W) remove(id, null);
  };
}
document.addEventListener('mousedown', e => { if (pop && !pop.contains(e.target) && !e.target.closest('.chip,.dchip')) closePop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop) { const id = pop.dataset.for; closePop(); const c = document.querySelector(`.chip[data-id="${id}"],.dchip[data-id="${id}"]`); c && c.focus(); } });
addEventListener('scroll', closePop, true); addEventListener('resize', closePop);

/* ==========================================================
   التقويم الشهري (الأسبوع يبدأ السبت كالأسبوعي)
   ========================================================== */
let monCur = new Date(); monCur.setDate(1);
fillDoctors($('monDoc'), { placeholder: 'كل الأطباء' });
if (OWN != null) { $('monDoc').value = OWN; $('monDoc').disabled = true; }
$('calDoc').onchange = $('dayDoc').onchange = $('monDoc').onchange = e => { ['calDoc', 'dayDoc', 'monDoc'].forEach(id => $(id).value = e.target.value); render(); };
$('prevM').onclick = () => { monCur = new Date(monCur.getFullYear(), monCur.getMonth() - 1, 1); renderMonth(); };
$('nextM').onclick = () => { monCur = new Date(monCur.getFullYear(), monCur.getMonth() + 1, 1); renderMonth(); };
$('todayM').onclick = () => { monCur = new Date(); monCur.setDate(1); renderMonth(); };
const MON_CHIPS = 3;
function renderMonth() {
  const y = monCur.getFullYear(), m = monCur.getMonth(), first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
  const start = weekStartOf(first), weeks = Math.ceil((Math.round((last - start) / 864e5) + 1) / 7);
  const from = ymd(start), to = ymd(addDays(start, weeks * 7 - 1)), docF = $('monDoc').value, todayS = today();
  const apps = listAppts().filter(a => a.date >= from && a.date <= to && (!docF || String(a.doctor) === docF));
  const clash = new Set(); apps.forEach(a => { if (hasClash(a)) clash.add(String(a.id)); });
  $('monLabel').textContent = fmt(first, { month: 'long', year: 'numeric' });
  let html = Array.from({ length: 7 }, (_, i) => `<div class="mh-d">${fmt(addDays(start, i), { weekday: 'long' })}</div>`).join('');
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i), s = ymd(d), day = apps.filter(a => a.date === s).sort((a, b) => a.time.localeCompare(b.time));
    const live = day.filter(a => a.status !== 'ملغي'), canc = day.length - live.length;
    html += `<div class="mcell${d.getMonth() !== m ? ' out' : ''}${s === todayS ? ' today' : ''}" data-date="${s}" style="--k:${Math.min(live.length / 8, 1).toFixed(2)}">
      <div class="mh"><button type="button" class="mnum" data-go="${s}" aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })} — ${live.length} موعد">${d.getDate()}</button>
        ${live.length ? `<span class="mcount" title="${live.length} موعد">${live.length}</span>` : ''}${W ? `<button type="button" class="madd" data-add="${s}" aria-label="حجز موعد في ${s}" title="حجز">+</button>` : ''}</div>
      <div class="ml">${live.slice(0, MON_CHIPS).map(a => {
        const st = (STATUS[a.status] || ['blue', 'booked'])[1], pn = nameOf('patients', a.patient), dn = doctorLabel(DB.find('doctors', a.doctor));
        return `<div class="chip mchip st-${st}${clash.has(String(a.id)) ? ' clash' : ''}" draggable="${W}" tabindex="0" role="button" data-id="${a.id}" style="--dc:${docColor(a.doctor)}" title="${esc(pn)} · ${esc(dn)} · ${esc(a.time)}"><span class="ct">${esc(a.time)}</span><span class="cn">${esc(pn)}</span></div>`;
      }).join('')}</div>
      ${live.length > MON_CHIPS ? `<button type="button" class="mx-more" data-go="${s}">+${live.length - MON_CHIPS} أخرى</button>` : ''}${canc ? `<span class="mx-c">ملغي ${canc}</span>` : ''}</div>`;
  }
  $('mon').style.setProperty('--rows', weeks);
  $('mon').innerHTML = html;
}
function goDay(s) { dayCur = parseYmd(s); setView('day'); renderDay(); }
function glowForm() {
  const form = $('aPat').closest('.card');
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  form.classList.remove('glow'); void form.offsetWidth; form.classList.add('glow');
  setTimeout(() => $('aPat')._comboInput.focus(), 350);
}
$('mon').addEventListener('click', e => {
  const chip = e.target.closest('.chip'); if (chip) return openPop(chip);
  const add = e.target.closest('[data-add]'); if (add) { $('aDate').value = add.dataset.add; return glowForm(); }
  const cell = e.target.closest('.mcell'); if (cell) goDay(cell.dataset.date);
});
$('mon').addEventListener('keydown', e => { const t = e.target; if ((e.key === 'Enter' || e.key === ' ') && t.classList.contains('chip')) { e.preventDefault(); openPop(t); } });
// سحب موعد إلى يوم آخر (يبقى الوقت كما هو) مع تراجع
let mDrag = null;
$('mon').addEventListener('dragstart', e => { const c = e.target.closest('.chip'); if (!c) return; mDrag = c.dataset.id; closePop(); e.dataTransfer.setData('text/plain', mDrag); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => c.classList.add('dragging'), 0); });
$('mon').addEventListener('dragend', () => { mDrag = null; $('mon').querySelectorAll('.dragging,.over').forEach(x => x.classList.remove('dragging', 'over')); });
$('mon').addEventListener('dragover', e => { const c = e.target.closest('.mcell'); if (c && mDrag) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; $('mon').querySelectorAll('.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); } });
$('mon').addEventListener('drop', e => {
  const cell = e.target.closest('.mcell'); if (!cell || !W) return; e.preventDefault();
  const id = e.dataTransfer.getData('text/plain') || mDrag, a = DB.find('appointments', id); if (!a || a.date === cell.dataset.date) return;
  const old = { date: a.date, time: a.time };
  DB.update('appointments', id, { date: cell.dataset.date }); render();
  toast('نُقل الموعد إلى ' + cell.dataset.date + ' ' + a.time + (hasClash(DB.find('appointments', id)) ? ' — تنبيه: تعارض مع موعد آخر للطبيب' : ''), 'ok', { action: 'تراجع', ms: 6000, onAction: () => { DB.update('appointments', id, old); render(); } });
});

/* ==========================================================
   قائمة الانتظار (waitlist): {patient, doctor|'', specialty|'', from, to, pref, note, urgent, status, created}
   الفتحة المتاحة = موعد ملغى في المستقبل لم يُحجز مكانه موعد فعّال لنفس الطبيب والوقت.
   ========================================================== */
const PREF_TXT = { any: 'أي وقت', morning: 'صباحاً', evening: 'مساءً' };
const nowKey = () => { const n = new Date(); return ymd(n) + ' ' + pad(n.getHours()) + ':' + pad(n.getMinutes()); };
const wlOpen = () => DB.get('waitlist').filter(w => w.status === 'منتظر');
function freeSlots() {
  const all = DB.get('appointments'), seen = new Set(), nk = nowKey();
  return all.filter(a => a.status === 'ملغي' && (a.date + ' ' + a.time) >= nk).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).filter(a => {
    const k = [a.doctor, a.date, a.time].join('|'); if (seen.has(k)) return false; seen.add(k);
    return !all.some(b => b.status !== 'ملغي' && String(b.doctor) === String(a.doctor) && b.date === a.date && b.time === a.time);
  });
}
function fits(w, a) {
  if (w.status !== 'منتظر' || String(w.patient) === String(a.patient)) return false;
  const d = DB.find('doctors', a.doctor);
  if (w.doctor) { if (String(w.doctor) !== String(a.doctor)) return false; }
  else if (w.specialty && (!d || String(d.specialty) !== String(w.specialty))) return false;
  if ((w.from && a.date < w.from) || (w.to && a.date > w.to)) return false;
  const h = parseInt(a.time, 10); if ((w.pref === 'morning' && h >= 12) || (w.pref === 'evening' && h < 12)) return false;
  return true;
}
const candidatesFor = a => wlOpen().filter(w => fits(w, a)).sort((x, y) => (!!y.urgent - !!x.urgent) || String(x.created).localeCompare(String(y.created)));
const wantText = w => [w.doctor ? doctorLabel(DB.find('doctors', w.doctor)) : '', !w.doctor && w.specialty ? 'تخصص: ' + nameOf('specialties', w.specialty) : ''].filter(Boolean).join('') || 'أي طبيب';

// عند الإلغاء: نبّه إلى المنتظرين المناسبين لهذه الفتحة
function offerFreedSlot(a) {
  const slot = freeSlots().find(s => String(s.id) === String(a.id)); if (!slot) return;
  const c = candidatesFor(slot); if (!c.length) return;
  const txt = `أُلغي موعد ${a.date} ${a.time} (${nameOf('doctors', a.doctor)}) — ${c.length} في قائمة الانتظار يناسبهم${c[0].urgent ? ' (بينهم أولوية)' : ''}`;
  if (W) toast(txt, 'ok', { action: 'عرض', ms: 10000, onAction: () => { setView('wait'); renderWait(); } });
  else if (me().role !== 'reception') notify({ to: 'reception', type: 'appt', text: txt, link: 'appointments.html#waitlist' });
}

function renderWait() {
  const open = wlOpen(); $('waitN').textContent = open.length || '';
  if (!CAN_WL) return;
  const slots = freeSlots().map(a => ({ a, c: candidatesFor(a) })), withC = slots.filter(s => s.c.length);
  $('wlSlots').innerHTML = withC.length
    ? `<div class="wl-slots"><h4 class="sub-h">${icon('alert')} فتحات متاحة تناسب المنتظرين (${withC.length})</h4>${withC.slice(0, 20).map(({ a, c }) => `<div class="wl-slot" data-slot="${a.id}">
        <div class="wl-when"><b>${esc(a.date)}</b> · ${esc(a.time)}</div><div class="wl-doc">${esc(doctorLabel(DB.find('doctors', a.doctor)))}</div>
        ${W ? `<select class="form-control wl-pick" aria-label="اختر المريض">${c.map(w => `<option value="${w.id}">${w.urgent ? '⚑ ' : ''}${esc(nameOf('patients', w.patient))}</option>`).join('')}</select><button type="button" class="btn btn-success btn-sm" data-book="${a.id}">${icon('check')} حجز له</button>` : `<span class="muted">${c.length} مناسب</span>`}</div>`).join('')}</div>`
      + (slots.length > withC.length ? `<div class="muted wl-note">${slots.length - withC.length} فتحة ملغاة أخرى بلا منتظر مناسب.</div>` : '')
    : `<div class="muted wl-note">${slots.length ? 'لا يناسب أحد المنتظرين الفتحات الملغاة حالياً (' + slots.length + ').' : 'لا توجد فتحات ملغاة قادمة.'}</div>`;
  const rows = open.sort((x, y) => (!!y.urgent - !!x.urgent) || String(x.created).localeCompare(String(y.created)));
  $('wlRows').innerHTML = rows.length ? rows.map((w, i) => {
    const n = slots.filter(s => fits(w, s.a)).length;
    return `<tr><td>${i + 1}${w.urgent ? ' <span class="badge red" title="أولوية">⚑</span>' : ''}</td><td><b>${esc(nameOf('patients', w.patient))}</b></td><td>${esc(wantText(w))}</td>
      <td>${w.from || w.to ? esc((w.from || '…') + ' ← ' + (w.to || '…')) : '—'}</td><td>${esc(PREF_TXT[w.pref] || '')}</td><td>${esc(w.note || '')}</td>
      <td>${n ? `<span class="badge green">${n}</span>` : '<span class="muted">—</span>'}</td>
      <td>${W ? `<button class="btn btn-danger btn-sm" data-wdel="${w.id}" aria-label="إزالة">${icon('trash', 14)}</button>` : ''}</td></tr>`;
  }).join('') : emptyRow(8, 'users', 'قائمة الانتظار فارغة', W ? 'أضف مريضاً يريد موعداً أبكر أو عند توفّر مكان' : '', '', '');
  hydrateIcons($('waitCard'));
}
if (W) {
  const fillWPat = () => fillPatients($('wPat'), '-- اختر المريض --');
  const fillWSpec = () => fillSelect($('wSpec'), 'specialties', { placeholder: '-- أي تخصص --' });
  const fillWDoc = () => fillDoctors($('wDoc'), { placeholder: '-- أي طبيب --', activeOnly: true, specialty: $('wSpec').value });
  fillWPat(); fillWSpec(); fillWDoc(); combobox($('wPat'), { refill: fillWPat }); $('wFrom').value = today();
  $('wSpec').onchange = () => { const k = $('wDoc').value; fillWDoc(); $('wDoc').value = [...$('wDoc').options].some(o => o.value === k) ? k : ''; };
  $('wDoc').onchange = () => { const d = DB.find('doctors', $('wDoc').value); if (d && d.specialty) $('wSpec').value = d.specialty; };
  $('wlForm').onsubmit = e => {
    e.preventDefault(); const msg = $('wMsg'); msg.className = 'msg err';
    const fail = (t, el) => { msg.textContent = t; markInvalid(el); };
    if (!$('wPat').value) return fail('اختر المريض', $('wPat'));
    if (!$('wSpec').value && !$('wDoc').value) return fail('حدّد التخصص أو الطبيب المطلوب', $('wSpec'));
    if ($('wTo').value && $('wFrom').value && $('wTo').value < $('wFrom').value) return fail('تاريخ النهاية قبل البداية', $('wTo'));
    if (wlOpen().some(w => String(w.patient) === $('wPat').value && String(w.doctor || '') === $('wDoc').value && String(w.specialty || '') === $('wSpec').value))
      return fail('المريض موجود في قائمة الانتظار لنفس الطلب', $('wPat'));
    DB.insert('waitlist', { patient: Number($('wPat').value), doctor: $('wDoc').value ? Number($('wDoc').value) : '', specialty: $('wSpec').value ? Number($('wSpec').value) : '',
      from: $('wFrom').value, to: $('wTo').value, pref: $('wPref').value, note: $('wNote').value.trim(), urgent: $('wUrg').checked, status: 'منتظر', created: new Date().toISOString() });
    msg.className = 'msg ok'; msg.textContent = 'أُضيف إلى قائمة الانتظار';
    $('wNote').value = ''; $('wUrg').checked = false; $('wTo').value = ''; $('wPat').value = ''; $('wPat')._combo && $('wPat')._combo.sync && $('wPat')._combo.sync();
    renderWait(); toast('أُضيف المريض إلى قائمة الانتظار', 'ok');
  };
  $('wlRows').onclick = e => {
    const b = e.target.closest('[data-wdel]'); if (!b) return; const rec = DB.find('waitlist', b.dataset.wdel); DB.remove('waitlist', rec.id); renderWait();
    toast('أُزيل من قائمة الانتظار', 'ok', { action: 'تراجع', ms: 6000, onAction: () => { DB.insert('waitlist', rec); renderWait(); } });
  };
  $('wlSlots').onclick = e => {
    const b = e.target.closest('[data-book]'); if (!b) return;
    const a = DB.find('appointments', b.dataset.book), wid = b.closest('.wl-slot').querySelector('.wl-pick').value, w = DB.find('waitlist', wid);
    if (!a || !w || w.status !== 'منتظر') return renderWait();
    if (!freeSlots().some(s => String(s.id) === String(a.id))) { toast('الفتحة لم تعد متاحة', 'err'); return renderWait(); }
    const rec = DB.insert('appointments', { patient: w.patient, doctor: a.doctor, date: a.date, time: a.time, status: 'محجوز', fromWait: w.id });
    DB.update('waitlist', w.id, { status: 'تم الحجز', bookedAppt: rec.id, bookedAt: new Date().toISOString() });
    $('aId').value = DB.nextId('appointments'); render(); flashRow($('rows'), rec.id);
    notifyDoctor(a.doctor, { type: 'appt', text: 'حُجز من قائمة الانتظار: ' + nameOf('patients', w.patient) + ' — ' + a.date + ' ' + a.time, link: 'myday.html' });
    toast('حُجز ' + nameOf('patients', w.patient) + ' في ' + a.date + ' ' + a.time, 'ok', { action: 'تراجع', ms: 7000, onAction: () => {
      DB.remove('appointments', rec.id); DB.update('waitlist', w.id, { status: 'منتظر', bookedAppt: null, bookedAt: null }); $('aId').value = DB.nextId('appointments'); render(); } });
  };
}
/* ==========================================================
   «لم يحضر»: التحويل التلقائي آخر اليوم في sweepNoShows (core/helpers.js). هنا القائمة للاتصال بأصحابها.
   حقول الموعد: noShowAt, autoNoShow, callAt, callResult, callNote, callBy, callTries, rebooked (رقم الموعد الجديد)
   ========================================================== */
const NS_DAYS = 30;
const NS_RESULTS = ['تم الرد — سيحضر', 'تم الرد — يريد موعداً جديداً', 'لا يرد', 'الرقم خاطئ أو مغلق', 'لا يرغب بالمتابعة'];
const apptPassed = a => (a.date + ' ' + (a.time || '00:00')) <= nowKey();
// انتهت المتابعة: أُعيد حجزه، أو سُجّل اتصال نتيجته غير «لا يرد» (لا يرد = يُعاد الاتصال)
const nsDone = a => !!a.rebooked || (!!a.callAt && a.callResult !== 'لا يرد');
function markNoShow(id) {
  const a = DB.find('appointments', id); if (!a || a.status !== 'محجوز') return;
  if (!apptPassed(a)) return toast('لم يحن وقت الموعد بعد', 'err');
  DB.update('appointments', id, { status: APPT_NOSHOW, noShowAt: new Date().toISOString(), autoNoShow: false }); render();
  toast('سُجّل «لم يحضر» — يظهر في قائمة المتابعة', 'ok');
}
function nsPendingCount() {
  const from = ymd(addDays(new Date(), -NS_DAYS));
  return DB.get('appointments').filter(a => a.status === APPT_NOSHOW && a.date >= from && !nsDone(a)).length;
}
function renderNoShow() {
  $('nsN').textContent = CAN_WL ? (nsPendingCount() || '') : '';
  if (!CAN_WL) return;
  const days = Number($('nsRange').value), from = days ? ymd(addDays(new Date(), -days)) : '', docF = $('nsDoc').value, showAll = $('nsAll').checked;
  const allNs = DB.get('appointments').filter(a => a.status === APPT_NOSHOW), times = {};
  allNs.forEach(a => { times[a.patient] = (times[a.patient] || 0) + 1; });
  const inRange = allNs.filter(a => (!from || a.date >= from) && (!docF || String(a.doctor) === docF));
  const rows = inRange.filter(a => showAll || !nsDone(a)).sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time));
  const pend = inRange.filter(a => !nsDone(a)).length;
  $('nsSum').textContent = pend ? pend + ' بانتظار المتابعة' : 'لا أحد بانتظار المتابعة';
  const phone = (v) => v ? `<a href="tel:${esc(String(v).replace(/[^\d+]/g, ''))}">${esc(v)}</a>` : '';
  $('nsRows').innerHTML = rows.length ? rows.map(a => {
    const p = DB.find('patients', a.patient) || {}, mob = fieldAllowed('patient', 'mobile') ? p.mobile : '', tel = fieldAllowed('patient', 'tel') ? p.tel : '';
    const rb = a.rebooked ? DB.find('appointments', a.rebooked) : null;
    const follow = a.rebooked
      ? `<span class="badge green">أُعيد حجزه</span>${rb ? `<span class="ns-note">${esc(rb.date)} · ${esc(rb.time)}</span>` : ''}`
      : a.callAt
        ? `<span class="badge ${a.callResult === 'لا يرد' ? 'orange' : 'blue'}">${esc(a.callResult || 'تم الاتصال')}</span><span class="ns-note">${esc(new Date(a.callAt).toLocaleDateString('ar-EG-u-nu-latn'))}${a.callBy ? ' · ' + esc(a.callBy) : ''}${a.callTries > 1 ? ' · محاولات ' + a.callTries : ''}${a.callNote ? ' — ' + esc(a.callNote) : ''}</span>`
        : '<span class="badge orange">لم يُتصل به</span>';
    return `<tr><td class="pt-name"><b>${esc(p.name || '')}</b> <small class="muted">ملف #${esc(a.patient)}</small>${times[a.patient] > 1 ? ` <span class="badge red" title="عدد مرات عدم الحضور">تكرر ×${times[a.patient]}</span>` : ''}</td>
      <td class="ns-phone">${phone(mob) || '<span class="muted">—</span>'}${tel ? `<small>${phone(tel)}</small>` : ''}</td>
      <td>${esc(nameOf('doctors', a.doctor))}</td><td>${esc(a.date)} · ${esc(a.time)}</td><td>${follow}</td>
      <td>${W ? `<button class="btn btn-primary btn-sm" data-nscall="${a.id}">${icon('phone', 14)} سجّل الاتصال</button> ${a.rebooked ? '' : `<button class="btn btn-success btn-sm" data-nsrebook="${a.id}">إعادة حجز</button>`}` : ''}</td></tr>`;
  }).join('') : emptyRow(6, 'check', showAll ? 'لا يوجد متخلفون في هذه الفترة' : 'لا أحد بانتظار المتابعة', 'يظهر هنا كل موعد مضى يومه دون حضور صاحبه', '', '');
  hydrateIcons($('nsCard'));
}
let nsCur = null, rebookFor = null;
if (CAN_WL) {
  fillDoctors($('nsDoc'), { placeholder: 'كل الأطباء' });
  $('nsResult').innerHTML = NS_RESULTS.map(r => `<option>${esc(r)}</option>`).join('');
  $('nsRange').onchange = $('nsDoc').onchange = $('nsAll').onchange = renderNoShow;
  $('nsRows').onclick = e => {
    const c = e.target.closest('[data-nscall]'), r = e.target.closest('[data-nsrebook]');
    if (c && W) {
      const a = DB.find('appointments', c.dataset.nscall); if (!a) return; nsCur = a.id;
      $('nsWho').textContent = nameOf('patients', a.patient) + ' — موعد ' + a.date + ' ' + a.time;
      $('nsResult').value = a.callResult && NS_RESULTS.includes(a.callResult) ? a.callResult : NS_RESULTS[0]; $('nsNote').value = a.callNote || '';
      openModal('nsModal');
    }
    if (r && W) startRebook(r.dataset.nsrebook);
  };
  $('nsX').onclick = $('nsCancel').onclick = () => closeModal('nsModal');
  $('nsSave').onclick = () => {
    const a = DB.find('appointments', nsCur); if (!a) return closeModal('nsModal');
    DB.update('appointments', a.id, { callAt: new Date().toISOString(), callResult: $('nsResult').value, callNote: $('nsNote').value.trim(), callBy: me().fullName, callTries: (a.callTries || 0) + 1 });
    closeModal('nsModal'); renderNoShow(); toast('سُجّل الاتصال', 'ok');
  };
}
// إعادة الحجز: يملأ نموذج الحجز بالمريض والطبيب ويبقى على المستخدم اختيار الوقت؛ عند الحفظ يُربط الموعد الجديد بالفائت
function startRebook(id) {
  const a = DB.find('appointments', id); if (!a) return;
  const d = DB.find('doctors', a.doctor), sync = el => el._combo && el._combo.sync && el._combo.sync();
  rebookFor = a.id; followFor = null;
  $('aPat').value = String(a.patient); sync($('aPat'));
  $('aSpec').value = d && d.specialty ? String(d.specialty) : ''; fillDoc();
  $('aDoc').value = d && d.active !== false ? String(a.doctor) : ''; sync($('aDoc'));
  $('aDate').value = today(); $('aTime').value = '';
  $('msg').className = 'msg'; $('msg').textContent = 'إعادة حجز لـ ' + nameOf('patients', a.patient) + ' بعد عدم الحضور — اختر الوقت ثم احفظ';
  glowForm();
}
function linkRebook(rec) {
  if (rebookFor == null) return;
  const old = DB.find('appointments', rebookFor);
  if (old && String(old.patient) === String(rec.patient)) DB.update('appointments', old.id, { rebooked: rec.id });
  rebookFor = null;
}

/* ==========================================================
   «مطلوب حجز متابعة»: كشف مكتمل حدّد فيه الطبيب موعد متابعة (visits.followUp) ولم يُحجز لصاحبه موعد.
   يُعدّ «مُنجزاً» إذا: ربطه الاستقبال بموعد من هذه القائمة (followBooked)، أو للمريض موعد فعّال لدى الطبيب نفسه بعد تاريخ الكشف،
   أو عاد المريض لنفس الطبيب بكشف لاحق، أو أُخرج بـ «لا يحتاج» (followSkip). حقول الكشف: followBooked, followSkip {at, by, reason, note}
   ========================================================== */
const FU_REASONS = ['المريض يرفض المتابعة', 'سيتابع عند طبيب أو جهة أخرى', 'حُجز خارج النظام / هاتفياً مع الطبيب', 'لم تعد المتابعة مطلوبة', 'أخرى'];
const FU_DONE = typeof VISIT_ST !== 'undefined' ? VISIT_ST.done : 'مكتمل';      // flow.js غير محمّل في هذه الصفحة
const fuReq = v => v.status === FU_DONE && !!v.followUp && v.followUp >= v.date;
// حالة المتابعة: 'booked' | 'back' | 'skip' | null (مطلوب حجزها)
function fuState(v) {
  if (v.followSkip) return 'skip';
  const bk = v.followBooked ? DB.find('appointments', v.followBooked) : null;
  if (bk && !apptInactive(bk.status)) return 'booked';
  const sameDoc = x => String(x.patient) === String(v.patient) && String(x.doctor) === String(v.doctor);
  if (DB.get('appointments').some(a => sameDoc(a) && !apptInactive(a.status) && a.date > v.date)) return 'booked';
  if (DB.get('visits').some(x => sameDoc(x) && String(x.id) !== String(v.id) && (x.date > v.date || (x.date === v.date && Number(x.id) > Number(v.id))))) return 'back';
  return null;
}
const fuDays = v => Math.round((parseYmd(v.followUp) - parseYmd(today())) / 864e5);   // سالب = متأخر
const fuAll = () => DB.get('visits').filter(fuReq);
const fuPending = () => fuAll().filter(v => !fuState(v));
function fuDayTxt(v) {
  const d = fuDays(v);
  return d < 0 ? `<span class="badge red">متأخر ${-d} يوم</span>` : d === 0 ? '<span class="badge orange">اليوم</span>' : `<span class="badge blue">بعد ${d} يوم</span>`;
}
function renderFollow() {
  $('fuN').textContent = CAN_WL ? (fuPending().length || '') : '';
  if (!CAN_WL) return;
  const rng = $('fuRange').value, docF = $('fuDoc').value, showAll = $('fuAll').checked;
  const inScope = fuAll().filter(v => !docF || String(v.doctor) === docF);
  const pend = inScope.filter(v => !fuState(v));
  const keep = v => rng === 'late' ? fuDays(v) < 0 : (rng === '7' || rng === '30') ? fuDays(v) <= Number(rng) : true;
  const rows = inScope.filter(v => showAll ? true : !fuState(v)).filter(v => showAll ? true : keep(v))
    .sort((x, y) => (!!fuState(x) - !!fuState(y)) || x.followUp.localeCompare(y.followUp));
  const late = pend.filter(v => fuDays(v) < 0).length;
  $('fuSum').textContent = pend.length ? pend.length + ' بانتظار الحجز' + (late ? ' · ' + late + ' متأخر' : '') : 'لا أحد بانتظار الحجز';
  const phone = x => x ? `<a href="tel:${esc(String(x).replace(/[^\d+]/g, ''))}">${esc(x)}</a>` : '';
  const STATE_TXT = { booked: 'حُجز موعد', back: 'عاد للطبيب', skip: 'لا يحتاج' };
  $('fuRows').innerHTML = rows.length ? rows.map(v => {
    const p = DB.find('patients', v.patient) || {}, mob = fieldAllowed('patient', 'mobile') ? p.mobile : '', tel = fieldAllowed('patient', 'tel') ? p.tel : '';
    const st = fuState(v), bk = v.followBooked ? DB.find('appointments', v.followBooked) : null;
    const nextAppt = DB.get('appointments').filter(a => String(a.patient) === String(v.patient) && String(a.doctor) === String(v.doctor) && !apptInactive(a.status) && a.date > v.date).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0] || bk;
    const status = st
      ? `<span class="badge green">${STATE_TXT[st]}</span>${st === 'booked' && nextAppt ? `<span class="ns-note">${esc(nextAppt.date)} · ${esc(nextAppt.time)}</span>` : ''}${st === 'skip' ? `<span class="ns-note">${esc(v.followSkip.reason || '')}${v.followSkip.note ? ' — ' + esc(v.followSkip.note) : ''}${v.followSkip.by ? ' · ' + esc(v.followSkip.by) : ''}</span>` : ''}`
      : fuDayTxt(v) + `<span class="ns-note">كشف ${esc(v.date)}</span>`;
    return `<tr><td class="pt-name"><b>${esc(p.name || '')}</b> <small class="muted">ملف #${esc(v.patient)}</small></td>
      <td class="ns-phone">${phone(mob) || '<span class="muted">—</span>'}${tel ? `<small>${phone(tel)}</small>` : ''}</td>
      <td>${esc(nameOf('doctors', v.doctor))}</td><td><b>${esc(v.followUp)}</b></td><td>${status}</td>
      <td>${W && !st ? `<button class="btn btn-success btn-sm" data-fubook="${v.id}">${icon('calendar', 14)} حجز</button> <button class="btn btn-gray btn-sm" data-fuskip="${v.id}">لا يحتاج</button>` : ''}</td></tr>`;
  }).join('') : emptyRow(6, 'check', showAll ? 'لا توجد متابعات في هذا العرض' : 'لا أحد بانتظار الحجز', 'يظهر هنا كل مريض حدّد له الطبيب موعد متابعة ولم يُحجز بعد', '', '');
  hydrateIcons($('fuCard'));
}
let followFor = null, fuCur = null;
if (CAN_WL) {
  fillDoctors($('fuDoc'), { placeholder: 'كل الأطباء' });
  $('fuReason').innerHTML = FU_REASONS.map(r => `<option>${esc(r)}</option>`).join('');
  $('fuRange').onchange = $('fuDoc').onchange = $('fuAll').onchange = renderFollow;
  $('fuRows').onclick = e => {
    const b = e.target.closest('[data-fubook]'), k = e.target.closest('[data-fuskip]');
    if (b && W) startFollowBook(b.dataset.fubook);
    if (k && W) {
      const v = DB.find('visits', k.dataset.fuskip); if (!v) return; fuCur = v.id;
      $('fuWho').textContent = nameOf('patients', v.patient) + ' — متابعة ' + v.followUp + ' (' + nameOf('doctors', v.doctor) + ')';
      $('fuReason').selectedIndex = 0; $('fuNote').value = '';
      openModal('fuModal');
    }
  };
  $('fuX').onclick = $('fuCancel').onclick = () => closeModal('fuModal');
  $('fuSave').onclick = () => {
    const v = DB.find('visits', fuCur); if (!v) return closeModal('fuModal');
    DB.update('visits', v.id, { followSkip: { at: new Date().toISOString(), by: me().fullName, reason: $('fuReason').value, note: $('fuNote').value.trim() } });
    closeModal('fuModal'); renderFollow(); toast('أُخرج من قائمة المتابعة', 'ok');
  };
}
// حجز المتابعة: يملأ النموذج بالمريض والطبيب وتاريخ المتابعة (أو اليوم إن فات)، ويبقى اختيار الوقت؛ عند الحفظ يُربط الموعد بالكشف
function startFollowBook(id) {
  const v = DB.find('visits', id); if (!v) return;
  const d = DB.find('doctors', v.doctor), sync = el => el._combo && el._combo.sync && el._combo.sync();
  followFor = v.id; rebookFor = null;
  $('aPat').value = String(v.patient); sync($('aPat'));
  $('aSpec').value = d && d.specialty ? String(d.specialty) : ''; fillDoc();
  $('aDoc').value = d && d.active !== false ? String(v.doctor) : ''; sync($('aDoc'));
  $('aDate').value = v.followUp >= today() ? v.followUp : today(); $('aTime').value = ''; $('aSt').value = 'محجوز';
  $('msg').className = 'msg';
  $('msg').textContent = 'حجز متابعة لـ ' + nameOf('patients', v.patient) + ' — موعد الطبيب المطلوب ' + v.followUp + (d && d.active === false ? ' (الطبيب غير فعّال — اختر طبيباً بديلاً)' : '') + ' — اختر الوقت ثم احفظ';
  glowForm();
  setTimeout(() => $('aTime').focus(), 600);
}
function linkFollow(rec) {
  if (followFor == null) return;
  const v = DB.find('visits', followFor);
  if (v && String(v.patient) === String(rec.patient)) DB.update('visits', v.id, { followBooked: rec.id });
  followFor = null;
}

/* ==========================================================
   تسلسل مريض جديد: patients.html ← appointments.html?newFor=رقم ← invoice.html?newFor=رقم&doc=الطبيب
   ========================================================== */
let seqFor = null;
(function startSeq() {
  const qs = new URLSearchParams(location.search), isNew = qs.has('newFor'), pid = qs.get('newFor') || qs.get('book');
  if (!pid || !W) return;
  history.replaceState(null, '', 'appointments.html');                // لا تُعاد التعبئة عند التحديث
  const p = DB.find('patients', pid); if (!p) return;
  const sync = el => el._combo && el._combo.sync && el._combo.sync();
  seqFor = isNew ? p.id : null; rebookFor = null; followFor = null;
  $('aPat').value = String(p.id); sync($('aPat'));
  $('aDate').value = today(); $('aTime').value = '';
  $('msg').className = 'msg ok';
  $('msg').textContent = 'حجز موعد ' + (isNew ? 'للمريض الجديد ' : 'للمريض ') + p.name + ' — اختر الطبيب والوقت ثم احفظ' + (isNew && can('invoices.write') ? '، وبعدها فاتورة الكشف.' : '.');
  glowForm();
  setTimeout(() => { const c = $('aDoc')._comboInput; if (c) c.focus(); }, 700);
})();
// بعد حفظ الحجز في هذا التسلسل: زر فاتورة الكشف (الطبيب مُعبّأ من الحجز)
function seqDone(rec) {
  if (seqFor == null || String(rec.patient) !== String(seqFor)) return;
  const pid = seqFor; seqFor = null;
  if (!can('invoices.write')) return;
  const href = 'invoice.html?newFor=' + encodeURIComponent(pid) + '&doc=' + encodeURIComponent(rec.doctor);
  $('seqBar').innerHTML = `<span>تم الحجز — الخطوة الأخيرة:</span><a class="btn btn-success" href="${href}">${icon('receipt', 16)} فاتورة الكشف</a><a class="btn btn-gray" href="apptslip.html?id=${rec.id}">${icon('printer', 16)} ورقة الموعد</a>`;
  $('seqBar').hidden = false;
  toast('تم الحجز', 'ok', { action: 'فاتورة الكشف', ms: 12000, onAction: () => { location.href = href; } });
}
addEventListener('storage', () => { if (!/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) render(); });

/* ==========================================================
   تذكيرات المواعيد عبر واتساب (wa.me): الاستقبال يضغط زراً لكل مريض
   الحالة تُحفظ على الموعد: remindAt / remindBy / remindFor (تاريخ+وقت الموعد وقت التذكير)
   ========================================================== */
let rmDay = addDays(new Date(), 1);
const rmPhone = a => { const p = DB.find('patients', a.patient) || {}; return (fieldAllowed('patient', 'mobile') && p.mobile) || (fieldAllowed('patient', 'tel') && p.tel) || ''; };
const rmCan = a => !!waNumber(rmPhone(a));
const rmOfDay = ds => listAppts().filter(a => a.date === ds && a.status === 'محجوز').sort((x, y) => x.time.localeCompare(y.time) || Number(x.id) - Number(y.id));
function copyText(txt) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(txt);
  return new Promise((ok, no) => {
    const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy') ? ok() : no(); } catch (e) { no(e); } ta.remove();
  });
}
function renderRemind() {
  if (!CAN_WL) return;
  const tm = ymd(addDays(new Date(), 1)), ds = ymd(rmDay), docF = $('rmDoc').value, showAll = $('rmAll').checked;
  $('rmN').textContent = rmOfDay(tm).filter(a => !remindOf(a) && rmCan(a)).length || '';
  $('rmLabel').textContent = fmt(rmDay, { weekday: 'long', day: 'numeric', month: 'long' }) + (ds === tm ? ' — غداً' : ds === today() ? ' — اليوم' : '');
  const all = rmOfDay(ds).filter(a => !docF || String(a.doctor) === docF);
  const todo = all.filter(a => !remindOf(a) && !remindPending(a) && rmCan(a)), sent = all.filter(remindOf).length, pend = all.filter(remindPending).length;
  const rows = showAll ? all : all.filter(a => !remindOf(a));
  $('rmSum').textContent = all.length ? sent + ' من ' + all.length + ' تم تذكيرهم' + (pend ? ' · ' + pend + ' بانتظار التأكيد' : '') : '';
  $('rmNextT').textContent = 'ابدأ التذكير' + (todo.length ? ' (' + todo.length + ')' : '');
  $('rmNext').disabled = !W || !todo.length;
  $('rmNext').hidden = !W;
  const phone = v => v ? `<a dir="ltr" href="tel:${esc(String(v).replace(/[^\d+]/g, ''))}">${esc(v)}</a>` : '<span class="muted">—</span>';
  $('rmRows').innerHTML = rows.length ? rows.map(a => {
    const p = DB.find('patients', a.patient) || {}, ph = rmPhone(a), url = waUrl(ph, remindText(a)), done = remindOf(a);
    const pending = remindPending(a), moved = !done && !pending && a.remindAt && a.remindFor && a.remindFor !== remindStamp(a);
    const st = pending
      ? `<span class="badge blue">بانتظار تأكيد الإرسال</span>${W ? `<span class="rm-conf"><button type="button" class="btn btn-success btn-sm" data-rmok="${a.id}">${icon('check', 14)} تم الإرسال</button><button type="button" class="btn btn-gray btn-sm" data-rmno="${a.id}">لم تُرسل</button></span>` : ''}`
      : moved
      ? `<span class="badge red">تغيّر الموعد — أعد التذكير</span><span class="ns-note">ذُكِّر سابقاً لموعد ${esc(a.remindFor)}</span>`
      : done
      ? `<span class="badge green">تم التذكير</span><span class="ns-note">${esc(new Date(a.remindAt).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }))}${a.remindBy ? ' · ' + esc(a.remindBy) : ''}${(a.remindCount || 0) > 1 ? ' · ×' + a.remindCount : ''}</span>`
      : '<span class="badge orange">لم يُذكَّر</span>';
    const act = !W ? '' : url
      ? `<a class="btn ${done ? 'btn-gray' : 'btn-success'} btn-sm rm-wa" href="${esc(url)}" target="_blank" rel="noopener" data-rm="${a.id}">${icon('whatsapp', 14)} ${done ? 'إعادة إرسال' : 'واتساب'}</a> <button type="button" class="btn btn-gray btn-sm" data-rmcopy="${a.id}" title="نسخ نص الرسالة" aria-label="نسخ نص الرسالة">${icon('file-text', 14)}</button>`
      : `<span class="muted">${ph ? 'رقم غير صالح' : 'لا يوجد رقم جوال'}</span>`;
    return `<tr data-id="${a.id}"><td><b>${esc(a.time)}</b></td><td class="pt-name"><b>${esc(p.name || '')}</b> <small class="muted">ملف #${esc(a.patient)}</small></td><td>${esc(nameOf('doctors', a.doctor))}</td><td class="ns-phone">${phone(ph)}</td><td>${st}</td><td>${act}</td></tr>`;
  }).join('') : emptyRow(6, 'check', all.length ? 'كل المرضى تم تذكيرهم' : 'لا مواعيد محجوزة في هذا اليوم', all.length ? 'يمكنك عرض من تم تذكيرهم من الخيار أعلاه' : 'غيّر اليوم أو الطبيب', '', '');
  hydrateIcons($('rmCard'));
}
if (CAN_WL) {
  fillDoctors($('rmDoc'), { placeholder: 'كل الأطباء' });
  $('rmDoc').onchange = $('rmAll').onchange = renderRemind;
  $('prevR').onclick = () => { rmDay = addDays(rmDay, -1); renderRemind(); };
  $('nextR').onclick = () => { rmDay = addDays(rmDay, 1); renderRemind(); };
  $('tmR').onclick = () => { rmDay = addDays(new Date(), 1); renderRemind(); };
  $('rmRows').onclick = e => {
    const w = e.target.closest('[data-rm]'), c = e.target.closest('[data-rmcopy]'), ok = e.target.closest('[data-rmok]'), no = e.target.closest('[data-rmno]');
    if (w && W) setTimeout(() => markRemindOpened(w.dataset.rm, renderRemind), 200);   // الرابط يُفتح أولاً ثم «بانتظار التأكيد»
    if (ok && W) confirmReminded(ok.dataset.rmok, renderRemind);
    if (no && W) cancelRemindPending(no.dataset.rmno, renderRemind);
    if (c && W) { const a = DB.find('appointments', c.dataset.rmcopy); if (a) copyText(remindText(a)).then(() => toast('نُسخ نص الرسالة', 'ok'), () => toast('تعذّر النسخ', 'err')); }
  };
  $('rmNext').onclick = () => {
    const a = rmOfDay(ymd(rmDay)).filter(x => !$('rmDoc').value || String(x.doctor) === $('rmDoc').value).find(x => !remindOf(x) && !remindPending(x) && rmCan(x));
    if (!a) return;
    window.open(waUrl(rmPhone(a), remindText(a)), '_blank', 'noopener');
    markRemindOpened(a.id, renderRemind);
  };
  // نص الرسالة + رمز الدولة
  const box = $('rmTplBox'), prev = () => {
    const a = rmOfDay(ymd(rmDay))[0] || { patient: (DB.get('patients')[0] || {}).id, doctor: (DB.get('doctors')[0] || {}).id, date: ymd(rmDay), time: '10:00' };
    $('rmPrev').textContent = remindFill($('rmTpl').value || REMIND_TPL_DEF.ar, a);
  };
  $('rmTplBtn').onclick = () => {
    box.hidden = !box.hidden; $('rmTplBtn').setAttribute('aria-expanded', !box.hidden);
    if (!box.hidden) { $('rmTpl').value = remindTpl(); $('rmCC').value = waCC(); prev(); $('rmTpl').focus(); }
  };
  $('rmTpl').oninput = prev;
  $('rmTplSave').onclick = () => {
    const cc = $('rmCC').value.replace(/\D/g, '');
    if (!cc) return toast('اكتب رمز الدولة (مثال: 970)', 'err');
    if (!$('rmTpl').value.trim()) return toast('نص الرسالة فارغ', 'err');
    try { localStorage.setItem(WA_TPL_KEY, $('rmTpl').value.trim()); localStorage.setItem(WA_CC_KEY, cc); } catch (e) { }
    toast('حُفظ نص الرسالة', 'ok'); renderRemind();
  };
  $('rmTplReset').onclick = () => {
    try { localStorage.removeItem(WA_TPL_KEY); localStorage.removeItem(WA_CC_KEY); } catch (e) { }
    $('rmTpl').value = remindTpl(); $('rmCC').value = waCC(); prev(); renderRemind(); toast('استُعيد الافتراضي', 'ok');
  };
}
function render() { renderCal(); renderDay(); renderMonth(); renderList(); renderWait(); renderNoShow(); renderFollow(); renderRemind(); }
hydrateIcons();
setView(view);
render();

// Server mode: poll PostgreSQL so bookings made on the public site appear
// without a manual reload. Skip while the tab is hidden.
if (SERVER_MODE) {
  setInterval(() => {
    if (document.visibilityState === "hidden") return;
    try {
      NabdAPI.hydrateTable("appointments");
      NabdAPI.hydrateTable("patients");
      render();
    } catch (e) { /* transient network error */ }
  }, 20000);
}
