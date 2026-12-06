buildLayout('online.html', 'الحجوزات الأونلاين');
// Server mode: PostgreSQL is authoritative; poll so public bookings appear live.
const SERVER_MODE = typeof NabdAPI !== "undefined" && NabdAPI.isServer();
/* الحجوزات القادمة من صفحة الحجز العامة (book.html): الاستقبال يرى من حجز، وعند وصوله يكمل بياناته ثم يسجّل حضوره.
   مصدر البيانات: مواعيد source = 'online'. حالة التسجيل من patients.regStatus (انظر regIncomplete في helpers.js). */
const CAN_ARRIVE = can('appointments.status');
let tab = 'pending';

// رابط صفحة الحجز العامة
const bkUrl = new URL('book.html', location.href).href;
$('bkLink').value = bkUrl; $('bkOpen').href = bkUrl;
$('bkCopy').onclick = () => {
  const done = () => toast('تم نسخ رابط صفحة الحجز', 'ok');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(bkUrl).then(done, () => { $('bkLink').select(); document.execCommand('copy'); done(); });
  else { $('bkLink').select(); document.execCommand('copy'); done(); }
};

const STATUS_CLS = { 'محجوز': 'blue', 'تم الحضور': 'green', 'ملغي': 'red', [APPT_NOSHOW]: 'orange' };
const onlineAppts = () => DB.get('appointments').filter(apptOnline);
const isPending = (a) => regIncomplete(DB.find('patients', a.patient)) && !apptInactive(a.status);   // ناقص التسجيل وموعده فعّال
const live = (a) => !apptInactive(a.status);
// رسوم الكشف: apptFeeInvoice / feeRemaining في core/helpers.js
const feeInvoice = apptFeeInvoice;
function feeBadge(a) {
  const i = feeInvoice(a);
  if (!i || i.situation === 'ملغية') return '<span class="badge orange">الكشف: لم يُحصَّل</span>';
  return feeRemaining(i) > 0 ? '<span class="badge orange">الكشف: غير مسدّد</span>' : '<span class="badge green">الكشف: مسدّد</span>';
}
const TABS = {
  pending: (a) => isPending(a),
  today: (a) => a.date === today(),
  upcoming: (a) => a.date > today() && live(a),
  all: () => true
};

// ما طلبه المريض في نموذج صفحة الهبوط (القسم / الطبيب المفضل / الفترة / ملاحظة) — يساعد الاستقبال على التأكد أو نقل الموعد
function webReqHtml(a) {
  const w = a.webReq;
  if (!w) return '';
  const L = [];
  if (w.dept && w.matched === false) L.push('⚠ القسم المطلوب «' + w.dept + '» غير متوفر في النظام');
  if (w.doctor && !w.docMatched) L.push('الطبيب المفضل: ' + w.doctor);
  if (w.date && w.date !== a.date) L.push('التاريخ المطلوب: ' + w.date);
  L.push('الفترة: ' + (w.period === 'evening' ? 'مساءً' : 'صباحاً'));
  if (w.note) L.push('ملاحظة: ' + w.note);
  return L.map(x => '<div class="muted" style="font-size:12px">' + esc(x) + '</div>').join('');
}

function render() {
  const all = onlineAppts(), q = $('q').value.trim().toLowerCase();
  Object.keys(TABS).forEach(k => {
    const n = all.filter(TABS[k]).length;
    $({ pending: 'nPending', today: 'nToday', upcoming: 'nUp', all: 'nAll' }[k]).textContent = n ? '(' + n + ')' : '';
  });
  document.querySelectorAll('#tabs button').forEach(b => { const on = b.dataset.t === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  const rows = all.filter(TABS[tab]).filter(a => {
    if (!q) return true;
    const p = DB.find('patients', a.patient) || {};
    return norm([p.name, p.mobile, a.bookingRef, a.id].join(' ')).includes(norm(q));
  }).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  $('rows').innerHTML = rows.length ? rows.map(a => {
    const p = DB.find('patients', a.patient) || {}, inc = regIncomplete(p), act = [];
    if (inc && live(a) && can('patients.write'))
      act.push(`<a class="btn btn-primary btn-sm" href="patients.html?complete=${encodeURIComponent(a.patient)}&back=online.html">${icon('edit', 14)} إكمال التسجيل</a>`);
    if (!inc && live(a) && can('invoices.write')) {
      const fi = feeInvoice(a);
      if (!fi || fi.situation === 'ملغية') act.push(`<a class="btn btn-success btn-sm" href="${feeUrl(a)}">${icon('receipt', 14)} تحصيل الكشف</a>`);
      else if (feeRemaining(fi) > 0) act.push(`<a class="btn btn-success btn-sm" href="invoice.html">${icon('receipt', 14)} سداد الفاتورة #${fi.id}</a>`);
    }
    if (!inc && a.status === 'محجوز' && CAN_ARRIVE)
      act.push(`<button type="button" class="btn btn-success btn-sm" data-arrive="${a.id}">وصل</button>`);
    if (!inc) act.push(`<button type="button" class="btn btn-gray btn-sm" data-file="${a.patient}">ملف المريض</button>`);
    return `<tr data-id="${a.id}"><td><b dir="ltr">${esc(a.bookingRef || '')}</b></td>
      <td>${esc(p.name || '—')}<div class="muted" dir="ltr" style="text-align:start">${esc(p.mobile || '')}</div></td>
      <td>${esc(nameOf('doctors', a.doctor))}${webReqHtml(a)}</td>
      <td>${esc(a.date)}<div class="muted">${esc(a.time)}</div></td>
      <td>${inc ? '<span class="badge inc-reg" style="margin:0">تسجيل ناقص</span>' : '<span class="badge green">مكتمل</span>'}</td>
      <td><span class="badge ${STATUS_CLS[a.status] || 'blue'}">${esc(a.status)}</span>${!inc && live(a) ? '<div style="margin-top:4px">' + feeBadge(a) + '</div>' : ''}</td>
      <td><div class="row-act">${act.join(' ')}</div></td></tr>`;
  }).join('') : emptyRow(7, 'globe',
      q ? 'لا نتائج مطابقة' : tab === 'pending' ? 'لا يوجد من ينتظر إكمال التسجيل' : 'لا توجد حجوزات أونلاين هنا',
      q ? 'جرّب اسماً أو جوالاً أو رمز حجز آخر' : 'عندما يحجز مريض من صفحة الحجز يظهر هنا', '', '');
}

$('tabs').onclick = e => { const b = e.target.closest('button[data-t]'); if (!b) return; tab = b.dataset.t; render(); };
$('q').oninput = render;
$('rows').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.file) { location.href = 'patients.html?file=' + encodeURIComponent(b.dataset.file); return; }
  if (b.dataset.arrive && CAN_ARRIVE) {
    const a = DB.find('appointments', b.dataset.arrive);
    if (!a || a.status !== 'محجوز' || refuseCheckIn(a)) return;
    const pn = nameOf('patients', a.patient);
    DB.update('appointments', a.id, { status: 'تم الحضور', arrivedAt: new Date().toISOString() });
    notifyDoctor(a.doctor, { type: 'arrive', text: 'وصل المريض ' + pn + ' (موعد ' + a.time + ')', link: 'myday.html' });
    printQueueTicket(DB.find('appointments', a.id) || a);   // تذكرة الدور
    toast('سُجّل وصول ' + pn, 'ok');
    render();
  }
};
// حجز جديد من صفحة book.html في تبويب آخر بنفس المتصفح: حدّث القائمة مباشرة
window.addEventListener('storage', () => render());
// بدء التبويب: الناقصون إن وُجدوا، وإلا حجوزات اليوم
tab = onlineAppts().some(TABS.pending) ? 'pending' : 'today';
render();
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
