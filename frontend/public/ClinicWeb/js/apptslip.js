buildLayout('apptslip.html', 'ورقة الموعد وبطاقة المريض');
/* apptslip.html?id=رقم_الموعد  → ورقة موعد صغيرة (الدور + رقم الملف + الطبيب + الوقت) مع تبديل إلى بطاقة المريض
   apptslip.html?id=رقم_الموعد&ticket=1 → تذكرة دور (الرقم + الطبيب) تُطبع عند حضور المريض؛ &auto=1 تطبعها فوراً (تستعملها printQueueTicket في helpers.js)
   apptslip.html?patient=رقم_المريض → بطاقة المريض فقط (بحجم بطاقة بنكية) */
const Q = new URLSearchParams(location.search);
const A = Q.get('id') ? scopedAppointments().find(x => String(x.id) === String(Q.get('id'))) : null;
const PID = A ? A.patient : Q.get('patient');
const P = PID ? scopedPatients().find(x => String(x.id) === String(PID)) : null;
const canName = fieldAllowed('patient', 'name');
const back = A ? 'appointments.html' : 'patients.html';
const AUTO = Q.get('auto') === '1';
let mode = A ? (Q.get('ticket') === '1' ? 'ticket' : 'slip') : 'card';

$('content').innerHTML = `<div class="actions no-print" style="margin:0 0 14px">
    <button class="btn btn-primary" id="pBtn">${icon('printer')} طباعة</button>
    ${A ? `<div class="seg" role="tablist" aria-label="نوع الورقة"><button type="button" data-m="slip">ورقة الموعد</button><button type="button" data-m="ticket">تذكرة الدور</button>${P ? '<button type="button" data-m="card">بطاقة المريض</button>' : ''}</div>` : ''}
    <a class="btn btn-gray" href="${back}">رجوع</a></div>
  <div class="slip-stage"><div id="sheet"></div></div>`;
$('pBtn').onclick = () => window.print();

const pad2 = n => String(n).padStart(2, '0');
const dayName = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('ar-EG', { weekday: 'long' }); };
const time12 = t => { const [h, m] = String(t || '00:00').split(':').map(Number); return pad2(h % 12 || 12) + ':' + pad2(m) + ' ' + (h < 12 ? 'ص' : 'م'); };
const brand = `<div class="sl-brand"><span class="sl-logo">${brandLogo(16)}</span><b>${esc(brandName('نظام العيادات الطبية'))}</b></div>`;

function pageSize(w, h) {                                              // يتجاوز @page A4 العامة
  let st = $('slipPage'); if (!st) { st = document.createElement('style'); st.id = 'slipPage'; document.head.appendChild(st); }
  st.textContent = `@page{size:${w}mm ${h}mm;margin:3mm}`;
}
function drawSlip() {
  pageSize(80, 105);
  const d = DB.find('doctors', A.doctor) || {}, spec = d.specialty ? nameOf('specialties', d.specialty) : '', clinic = d.clinic ? nameOf('clinics', d.clinic) : '';
  const off = apptInactive(A.status);
  $('sheet').className = 'slip'; $('pBtn').disabled = off;
  $('sheet').innerHTML = `${brand}<div class="sl-title">ورقة موعد</div>
    ${off ? `<div class="sl-off">الموعد ${esc(A.status)} — لا تُطبع هذه الورقة</div>` : ''}
    <div class="sl-nums">
      <div><span>الدور</span><b>${pad2(apptTicket(A))}</b></div>
      <div><span>رقم الملف</span><b>${esc(P ? P.id : A.patient)}</b></div>
    </div>
    <div class="sl-row"><span>المريض</span><b>${canName && P ? esc(P.name) : '#' + esc(A.patient)}</b></div>
    <div class="sl-row"><span>الطبيب</span><b>${esc(d.name || nameOf('doctors', A.doctor))}</b></div>
    ${spec || clinic ? `<div class="sl-row sm"><span></span><b>${esc([spec, clinic].filter(Boolean).join(' · '))}</b></div>` : ''}
    <div class="sl-when"><b>${esc(time12(A.time))}</b><span>${esc(dayName(A.date))} · ${esc(A.date)}</span></div>
    <p class="sl-note">يرجى إبراز هذه الورقة عند الاستقبال.</p>
    <div class="sl-foot">طُبع بواسطة ${esc(me().fullName || '')} · ${esc(new Date().toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }))}</div>`;
}
/* عدد المنتظرين قبله: نفس ترتيب شاشة الطابور (حضر ولم يبدأ كشفه، حسب وقت الموعد) */
function aheadOf(a) {
  const visits = DB.get('visits');
  const waiting = DB.get('appointments')
    .filter(x => x.date === a.date && String(x.doctor) === String(a.doctor) && x.status === 'تم الحضور' && !visits.some(v => String(v.appt) === String(x.id)))
    .sort((x, y) => String(x.time).localeCompare(String(y.time)) || Number(x.id) - Number(y.id));
  const i = waiting.findIndex(x => String(x.id) === String(a.id));
  return i < 0 ? null : i;
}
function drawTicket() {
  pageSize(80, 78);
  const d = DB.find('doctors', A.doctor) || {}, spec = d.specialty ? nameOf('specialties', d.specialty) : '', clinic = d.clinic ? nameOf('clinics', d.clinic) : '';
  const hasVisit = DB.get('visits').some(v => String(v.appt) === String(A.id));
  const why = apptInactive(A.status) ? 'الموعد ' + A.status + ' — لا تُطبع التذكرة'
    : A.date !== today() ? 'تذكرة الدور لمواعيد اليوم فقط'
    : A.status !== 'تم الحضور' ? 'سجّل حضور المريض أولاً لطباعة تذكرة الدور'
    : hasVisit ? 'بدأ كشف هذا المريض — لا حاجة لتذكرة' : '';
  $('sheet').className = 'slip tk'; $('pBtn').disabled = !!why;
  const ahead = why ? null : aheadOf(A);
  const arrived = A.arrivedAt ? new Date(A.arrivedAt) : new Date();
  $('sheet').innerHTML = `${brand}<div class="sl-title">تذكرة دور</div>
    ${why ? `<div class="sl-off">${esc(why)}</div>` : ''}
    <div class="tk-no"><span>رقمك</span><b>${pad2(apptTicket(A))}</b></div>
    <div class="tk-doc"><span>الطبيب</span><b>${esc(d.name || nameOf('doctors', A.doctor))}</b>${spec || clinic ? `<small>${esc([spec, clinic].filter(Boolean).join(' · '))}</small>` : ''}</div>
    ${ahead != null ? `<div class="sl-row"><span>بانتظار الدور قبلك</span><b>${ahead}</b></div>` : ''}
    <div class="sl-row"><span>وقت الحضور</span><b>${esc(time12(pad2(arrived.getHours()) + ':' + pad2(arrived.getMinutes())))} · ${esc(A.date)}</b></div>
    <p class="sl-note">انتظر حتى يظهر رقمك على شاشة الطابور.</p>
    <div class="sl-foot">طُبع بواسطة ${esc(me().fullName || '')} · ${esc(new Date().toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }))}</div>`;
}
function drawCard() {
  pageSize(86, 54);
  $('pBtn').disabled = !P;
  $('sheet').className = 'slip card-s';
  $('sheet').innerHTML = !P ? '<p style="padding:12px">المريض غير موجود أو غير متاح لك.</p>' : `${brand}
    <div class="sl-cname">${canName ? esc(P.name) : 'مريض #' + esc(P.id)}</div>
    <div class="sl-cno"><span>رقم الملف</span><b>${esc(P.id)}</b></div>
    <div class="sl-cfoot">${P.date ? 'تاريخ التسجيل: ' + esc(String(P.date).slice(0, 10)) : ''}</div>`;
}
function draw() {
  document.querySelectorAll('.seg button').forEach(b => { const on = b.dataset.m === mode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  if (!A && !P) { $('pBtn').disabled = true; $('sheet').className = 'slip'; $('sheet').innerHTML = '<p style="padding:12px">الموعد أو المريض غير موجود أو غير متاح لك.</p>'; return; }
  A && mode === 'ticket' ? drawTicket() : A && mode === 'slip' ? drawSlip() : drawCard();
}
document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
hydrateIcons(); draw(); hydrateIcons();

/* طباعة تلقائية داخل iframe مخفي (من printQueueTicket): تُطبع مرة واحدة ثم يُزال الإطار */
if (AUTO && mode === 'ticket' && A && !$('pBtn').disabled) {
  const done = () => { try { const f = parent.document.getElementById('qtFrame'); if (f) f.remove(); } catch (e) {} };
  addEventListener('afterprint', done);
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(() => { try { focus(); print(); } catch (e) { done(); } }, 150));
} else if (AUTO) { try { const f = parent.document.getElementById('qtFrame'); if (f) f.remove(); } catch (e) {} }
