buildLayout('daily.html', 'ملخص اليوم');
/* ملخص نهاية اليوم للاستقبال (قراءة فقط): المواعيد (حضر / لم يحضر / ملغي)، المقبوض حسب الطريقة، الفواتير غير المسددة.
   المصادر: appointments, visits, payments / refunds / expenses (حسب dateKey)، invoices (المتبقي = invRemaining). */
const params = new URLSearchParams(location.search);
let day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : today();
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const dayLabel = s => parse(s).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const nowHm = () => { const n = new Date(); return pad(n.getHours()) + ':' + pad(n.getMinutes()); };
const stat = (ic, n, l, extra) => `<div class="stat"><span class="ic">${icon(ic)}</span><div class="n">${n}</div><div class="l">${l}</div>${extra ? `<div class="muted dy-sub">${extra}</div>` : ''}</div>`;
const invDay = i => i.dateKey || i.date || '';

$('content').innerHTML = `
  <div class="toolbar no-print dy-bar">
    <div class="cal-nav">
      <button type="button" class="btn btn-gray btn-sm" id="dPrev" aria-label="اليوم السابق">${icon('chevron-right')}</button>
      <input class="form-control" id="dDate" type="date" max="${today()}" aria-label="اليوم">
      <button type="button" class="btn btn-gray btn-sm" id="dNext" aria-label="اليوم التالي">${icon('chevron-left')}</button>
      <button type="button" class="btn btn-gray btn-sm" id="dToday">اليوم</button>
    </div>
    <button type="button" class="btn btn-primary" id="dPrint">${icon('printer')} طباعة الملخص</button>
  </div>
  <div class="dy-print"><h2>${esc(brandTitle('نظام العيادات الطبية'))} — ملخص نهاية اليوم</h2></div>
  <h3 class="dy-title" id="dTitle" aria-live="polite"></h3>
  <div id="dBody"></div>`;

function render() {
  $('dDate').value = day; $('dNext').disabled = day >= today();
  $('dTitle').textContent = dayLabel(day) + (day === today() ? ' — اليوم' : '');
  const isToday = day === today();

  /* ---------- المواعيد ---------- */
  const A = DB.get('appointments').filter(a => a.date === day);
  const visits = DB.get('visits');
  const started = new Set(visits.map(v => String(v.appt)));
  const att = A.filter(a => a.status === 'تم الحضور');
  const noshow = A.filter(a => a.status === APPT_NOSHOW);
  const canc = A.filter(a => a.status === 'ملغي');
  const booked = A.filter(a => a.status === 'محجوز' && !started.has(String(a.id)));
  // اليوم: «محجوز» مضى وقته ولم يحضر صاحبه = غائب فعلياً (يتحوّل رسمياً «لم يحضر» أول يوم لاحق)
  const lapsed = booked.filter(a => !isToday || (a.time || '00:00') <= nowHm());
  const pending = booked.filter(a => !lapsed.includes(a));
  const absent = noshow.length + lapsed.length;
  const doneV = visits.filter(v => v.date === day && v.status === VISIT_ST.done).length;

  const docs = [...new Set(A.map(a => String(a.doctor)))].map(id => {
    const mine = A.filter(a => String(a.doctor) === id), has = a => mine.filter(a);
    const lp = has(a => lapsed.includes(a)).length;
    return { name: nameOf('doctors', id), n: mine.length, att: has(a => a.status === 'تم الحضور').length, ab: has(a => a.status === APPT_NOSHOW).length + lp,
      canc: has(a => a.status === 'ملغي').length, pend: has(a => pending.includes(a)).length,
      done: visits.filter(v => String(v.doctor) === id && v.date === day && v.status === VISIT_ST.done).length };
  }).sort((x, y) => y.n - x.n);

  /* ---------- المال ---------- */
  const pays = DB.get('payments').filter(r => r.dateKey === day && finLive(r));
  const refs = DB.get('refunds').filter(r => r.dateKey === day && finLive(r));
  const exps = DB.get('expenses').filter(r => r.dateKey === day && finLive(r));
  const collected = finSum(pays), refunded = finSum(refs), spent = finSum(exps);
  const byM = PAY_METHODS.map(m => [m, finSum(pays.filter(r => r.method === m))]);
  const unclosed = [...pays, ...refs, ...exps].filter(r => !r.closeId).length;
  const lastClose = finLastClose();

  /* ---------- الفواتير غير المسددة ---------- */
  const live = DB.get('invoices').filter(i => i.situation !== 'ملغية' && invRemaining(i) > 0);
  const unpaidDay = live.filter(i => invDay(i) === day).sort((a, b) => invRemaining(b) - invRemaining(a));
  const older = live.filter(i => invDay(i) && invDay(i) < day);
  const unpaidSum = finSum(unpaidDay.map(i => ({ amount: invRemaining(i) }))), olderSum = finSum(older.map(i => ({ amount: invRemaining(i) })));

  const MONEY = n => money(n);
  $('dBody').innerHTML = `
    <section class="card dy-sec"><h3>${icon('calendar')} المواعيد</h3>
      <div class="stats">
        ${stat('users', A.length, 'مواعيد اليوم')}
        ${stat('check', att.length, 'حضروا', doneV ? 'أنهوا الكشف: ' + doneV : '')}
        ${stat('phone', absent, 'لم يحضروا', lapsed.length ? (lapsed.length + ' لم تُسجَّل «لم يحضر» بعد') : '')}
        ${stat('x', canc.length, 'ملغية')}
        ${pending.length ? stat('clock', pending.length, 'لم يحن موعدها بعد') : ''}
      </div>
      ${docs.length ? `<div class="table-wrap"><table class="grid"><thead><tr><th>الطبيب</th><th>المواعيد</th><th>حضروا</th><th>لم يحضروا</th><th>ملغية</th>${pending.length ? '<th>لم يحن</th>' : ''}<th>كشوفات مكتملة</th></tr></thead><tbody>${docs.map(d =>
        `<tr><td>${esc(d.name)}</td><td>${d.n}</td><td>${d.att}</td><td>${d.ab}</td><td>${d.canc}</td>${pending.length ? `<td>${d.pend}</td>` : ''}<td>${d.done}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted">لا مواعيد في هذا اليوم.</p>'}
      ${absent ? `<p class="muted no-print dy-link">${icon('phone', 14)} <a href="appointments.html#noshow">قائمة من لم يحضروا للاتصال بهم</a></p>` : ''}
    </section>

    <section class="card dy-sec"><h3>${icon('banknote')} المقبوض</h3>
      <div class="stats">
        ${stat('banknote', MONEY(collected), 'المقبوض', pays.length + ' سند قبض')}
        ${byM.map(([m, v]) => stat(m === 'نقد' ? 'banknote' : 'receipt', MONEY(v), 'منه ' + m)).join('')}
        ${refs.length ? stat('undo', MONEY(refunded), 'مرتجعات', refs.length + ' مرتجع') : ''}
        ${exps.length ? stat('cart', MONEY(spent), 'مصاريف', exps.length + ' مصروف') : ''}
      </div>
      ${(refs.length || exps.length) ? `<p>الصافي بعد المرتجعات والمصاريف: <b>${MONEY(finNum(collected - refunded - spent))}</b></p>` : ''}
      ${unclosed ? `<div class="sh-alert no-print">${icon('alert')} <span>${unclosed} حركة ليوم ${esc(day)} لم تُقفل في إغلاق الصندوق. <a href="cashier.html">افتح الصندوق</a></span></div>`
        : `<p class="muted">${pays.length + refs.length + exps.length ? 'كل حركات اليوم مُقفلة في الصندوق' : 'لا حركات مالية في هذا اليوم'}${lastClose && lastClose.date ? ' — آخر إغلاق: ' + esc(lastClose.date) : ''}.</p>`}
    </section>

    <section class="card dy-sec"><h3>${icon('receipt')} فواتير غير مسددة</h3>
      <div class="stats">
        ${stat('receipt', unpaidDay.length, 'فواتير اليوم غير مسددة', unpaidDay.length ? 'المتبقي ' + MONEY(unpaidSum) : '')}
        ${stat('alert', older.length, 'متأخرات من أيام سابقة', older.length ? 'المتبقي ' + MONEY(olderSum) : '')}
      </div>
      ${unpaidDay.length ? `<div class="table-wrap"><table class="grid"><thead><tr><th>الفاتورة</th><th>المريض</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th class="no-print"></th></tr></thead><tbody>${unpaidDay.map(i => {
        const net = Number(i.sum || 0) - Number(i.discount || 0) - Number(i.returned || 0);
        return `<tr><td>#${esc(i.id)}</td><td>${esc(patName(i.patient))}</td><td>${MONEY(net)}</td><td>${MONEY(Number(i.paid || 0))}</td><td><b>${MONEY(invRemaining(i))}</b></td><td class="no-print"><a class="btn btn-gray btn-sm" href="invoice.html">فتح الفواتير</a></td></tr>`; }).join('')}</tbody></table></div>`
        : '<p class="muted">كل فواتير هذا اليوم مسددة.</p>'}
    </section>
    <p class="muted dy-foot">طُبع بواسطة ${esc(me().fullName || '')} · ${esc(new Date().toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }))}</p>`;
  hydrateIcons();
}
$('dDate').onchange = () => { if ($('dDate').value) { day = $('dDate').value > today() ? today() : $('dDate').value; render(); } };
$('dPrev').onclick = () => { day = shift(day, -1); render(); };
$('dNext').onclick = () => { if (day < today()) { day = shift(day, 1); render(); } };
$('dToday').onclick = () => { day = today(); render(); };
$('dPrint').onclick = () => window.print();
addEventListener('storage', () => { if (!/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) render(); });
hydrateIcons(); render();
