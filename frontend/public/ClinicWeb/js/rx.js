buildLayout('rx.html', 'الوصفات الطبية');
const CAN_DISP = can('rx.dispense');
let filter = 'active', q = '';
$('content').innerHTML = `
  <div class="stats" id="stats"></div>
  <div class="card quick-bar" id="qBar">
    ${icon('search', 18)}<input class="form-control" id="qb" autocomplete="off" placeholder="صرف سريع: امسح باركود الوصفة أو الدواء، أو اكتب رقم الوصفة / اسم المريض / اسم الدواء ثم Enter" aria-label="صرف سريع">
    <span class="muted" id="qbHint"></span>
  </div>
  <div class="card table-wrap" style="padding:0">
    <div class="toolbar" style="padding:14px 14px 0">
      <div class="seg" id="seg"><button type="button" data-f="active" class="on">بانتظار الصرف</button><button type="button" data-f="done">المصروفة</button><button type="button" data-f="all">الكل</button></div>
      <input class="form-control search" id="q" placeholder="بحث باسم المريض أو رقم الوصفة أو الدواء...">
    </div>
    <table class="grid"><thead><tr><th>رقم</th><th>المريض</th><th>الطبيب</th><th>الوقت</th><th>الأدوية</th><th>الحالة</th><th></th></tr></thead><tbody id="rows"></tbody></table>
  </div>
  <div class="modal" id="dModal"><div class="modal-box" style="max-width:860px">
    <div class="modal-head"><h3 id="dTitle"></h3><button class="x" type="button" id="dClose" aria-label="إغلاق">${icon('x', 18)}</button></div>
    <div id="dBody"></div>
    <div class="msg err" id="dMsg"></div>
    <div class="modal-foot"><button class="btn btn-success" id="dOk" type="button">${icon('check')} تأكيد الصرف</button><button class="btn btn-primary" id="dAll" type="button" title="يملأ أقصى كمية متاحة لكل دواء ويصرف فوراً">${icon('check')} صرف الوصفة كاملة</button><a class="btn btn-gray" id="dLabel" href="#" hidden>${icon('printer')} ملصقات الجرعة</a><button class="btn btn-danger" id="dCancel" type="button">إغلاق</button></div>
  </div></div>`;
hydrateIcons();
let cur = null;

function stats() {
  const all = DB.get('rx'), meds = DB.get('medicines').filter(m => m.active !== false);
  const low = meds.filter(m => medStatus(m).low).length, exp = meds.filter(m => medStatus(m).expired || medStatus(m).soon).length;
  const open = all.filter(isRxOpen), unpaid = open.filter(r => !rxPayment(r).ok).length;
  $('stats').innerHTML = [['بانتظار السداد', unpaid, 'lock'], ['جاهزة للصرف', open.length - unpaid, 'clock'], ['مصروفة جزئياً', all.filter(r => r.status === RX_ST.part).length, 'pill'],
    ['صُرفت اليوم', all.filter(r => r.dispensedAt && new Date(r.dispensedAt).toDateString() === new Date().toDateString()).length, 'check'], ['مخزون منخفض', low, 'package'], ['قارب/انتهى', exp, 'alert']]
    .map(c => `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`).join('');
}
function render() {
  stats();
  const nq = norm(q);
  const list = DB.get('rx').filter(r => r.status !== RX_ST.cancel).filter(r =>
    filter === 'all' || (filter === 'active' ? [RX_ST.new, RX_ST.part].includes(r.status) : r.status === RX_ST.done))
    .filter(r => !nq || norm(nameOf('patients', r.patient) + ' ' + r.id + ' ' + r.items.map(i => i.name).join(' ')).includes(nq)).sort((a, b) => filter === 'done' ? b.created.localeCompare(a.created) : a.created.localeCompare(b.created));
  $('rows').innerHTML = list.length ? list.map(r => { const pay = isRxOpen(r) ? rxPayment(r) : { ok: true }, go = isRxOpen(r) && CAN_DISP && pay.ok; return `<tr><td>${r.id}</td><td>${esc(nameOf('patients', r.patient))}</td><td>${esc(nameOf('doctors', r.doctor))}</td>
    <td>${esc(timeText(r.created))}</td><td>${esc(r.items.map(i => i.name).join('، '))}</td><td><span class="badge ${RX_BADGE[r.status]}">${esc(r.status)}</span>${pay.ok ? '' : ` <span class="badge red" title="${esc(pay.text)}">${icon('lock', 12)} بانتظار السداد</span>`}</td>
    <td><button class="btn ${go ? 'btn-success' : 'btn-primary'} btn-sm" data-open="${r.id}">${go ? 'صرف' : 'عرض'}</button> <a class="btn btn-gray btn-sm" href="rxprint.html?id=${r.id}" title="طباعة الوصفة">${icon('printer', 12)}</a>${r.items.some(i => i.dispensed > 0) ? ` <a class="btn btn-gray btn-sm" href="doselabel.html?id=${r.id}" title="ملصقات الجرعة">${icon('file-text', 12)}</a>` : ''}</td></tr>`; }).join('')
    : emptyRow(7, 'pill', filter === 'active' ? 'لا توجد وصفات بانتظار الصرف' : 'لا توجد وصفات', 'تظهر هنا الوصفات التي يرسلها الأطباء', '', '');
}
$('seg').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; document.querySelectorAll('#seg button').forEach(x => x.classList.toggle('on', x === b)); render(); };
$('q').oninput = e => { q = e.target.value; render(); };
$('rows').onclick = e => { const b = e.target.closest('[data-open]'); if (b) openRx(b.dataset.open); };
$('dClose').onclick = $('dCancel').onclick = () => closeModal('dModal');

let scanned = new Set(), subArm = '';
// نص الدفعات للعرض: كل دفعة داخل <bdi> حتى لا تختلط أرقام التواريخ مع اتجاه العربية
const lotsHtml = used => (used || []).map(u => `<bdi>${esc(u.lot || '—')}${u.expiry ? ' · ' + esc(u.expiry) : ''}</bdi> × ${esc(u.qty)}`).join('، ');
// أي الدفعات ستُصرف (الأقدم انتهاءً أولاً) حسب الكمية المكتوبة في كل خانة
function paintPlans() {
  document.querySelectorAll('#dBody input[data-i]').forEach(inp => {
    const it = cur.items[Number(inp.dataset.i)], n = Number(inp.value) || 0, box = document.querySelector(`[data-plan="${inp.dataset.i}"]`);
    if (!box) return;
    const pl = n > 0 ? fifoPreview(it.med, n) : [];
    box.innerHTML = pl.length ? 'من: ' + lotsHtml(pl) + (pl.length > 1 ? ' <span class="badge orange">أكثر من دفعة</span>' : '') : '';
  });
}
$('dBody').addEventListener('input', e => { if (e.target.matches('input[data-i]')) paintPlans(); });

// مسح باركود دواء داخل نافذة الصرف: يؤكد أن العبوة المسحوبة هي دواء من هذه الوصفة
$('dBody').addEventListener('keydown', e => {
  if (e.target.id !== 'dScan' || e.key !== 'Enter') return;
  e.preventDefault();
  const code = e.target.value.trim(); e.target.value = ''; if (!code) return;
  const med = DB.get('medicines').find(m => m.barcode && m.barcode === code), msg = $('dScanMsg');
  const idx = med ? cur.items.findIndex(x => String(x.med) === String(med.id) && x.qty > x.dispensed) : -1;
  if (!med) { msg.className = 'muted err'; msg.textContent = 'باركود غير مسجّل في المخزون'; return; }
  if (idx < 0) { msg.className = 'muted err'; msg.textContent = 'تنبيه: ' + med.name + ' ليس ضمن هذه الوصفة!'; toast('هذا الدواء ليس ضمن الوصفة: ' + med.name, 'err'); return; }
  scanned.add(idx); msg.className = 'muted ok'; msg.textContent = '✓ ' + med.name;
  const inp = document.querySelector(`#dBody input[data-i="${idx}"]`); const tr = inp && inp.closest('tr');
  if (tr) { tr.classList.add('scanned'); if (!tr.querySelector('.scan-ok')) tr.firstElementChild.insertAdjacentHTML('afterbegin', `<span class="badge green scan-ok">${icon('check', 12)} تم التحقق</span> `); }
});

// استبدال دواء ناقص ببديل (ضغطتان: الأولى تُسلِّح الزر)
$('dBody').addEventListener('click', e => {
  const b = e.target.closest('[data-sub]'); if (!b || !CAN_DISP) return;
  const key = b.dataset.sub + ':' + b.dataset.m;
  if (subArm !== key) { subArm = key; b.classList.remove('btn-gray'); b.classList.add('btn-warn'); b.textContent = 'اضغط للتأكيد'; return; }
  const rx = DB.find('rx', cur.id), i = Number(b.dataset.sub), it = rx.items[i], sub = DB.find('medicines', b.dataset.m), p = DB.find('patients', rx.patient);
  if (!it || !sub || !medSubstitutes(DB.find('medicines', it.med) || it, p).some(x => String(x.id) === String(sub.id))) return toast('البديل لم يعد متاحاً', 'err');
  const rem = it.qty - it.dispensed, items = rx.items.map(x => Object.assign({}, x));
  const nl = { med: sub.id, name: sub.name, strength: sub.strength, form: sub.form, price: Number(it.price), units: it.units, freq: it.freq, days: it.days, qty: rem, note: it.note || '', dispensed: 0,
    substituteFor: it.substituteFor || { med: it.med, name: it.name, strength: it.strength, form: it.form } };
  if (it.dispensed > 0) { items[i].qty = it.dispensed; items.splice(i + 1, 0, nl); } else items[i] = nl;    // صُرف جزء: يبقى المصروف كما هو والباقي يصبح بديلاً
  DB.update('rx', rx.id, { items });
  notifyDoctor(rx.doctor, { type: 'rx', text: `استُبدل ${it.name} ${it.strength || ''} بـ ${sub.name} ${sub.strength || ''} (نفس المادة الفعّالة) في الوصفة #${rx.id} للمريض ${nameOf('patients', rx.patient)}`, link: 'visit.html?id=' + rx.visit + '#rx' });
  syncInvoice(rx.visit);
  toast('تم الاستبدال: ' + sub.name, 'ok'); render(); openRx(rx.id);
});

function openRx(id) {
  cur = DB.find('rx', id); if (!cur) return;
  const pay = isRxOpen(cur) ? rxPayment(cur) : { ok: true }, pending = isRxOpen(cur) && CAN_DISP && pay.ok, p = DB.find('patients', cur.patient);
  const visit = DB.find('visits', cur.visit), dx = visit && fieldAllowed('visit', 'diagnosis') ? visit.diagnosis : '';
  $('dTitle').textContent = 'وصفة #' + cur.id + ' — ' + nameOf('doctors', cur.doctor);
  $('dMsg').textContent = '';
  scanned = new Set(); subArm = '';
  $('dBody').innerHTML = `${pending ? `<div class="scan-row">${icon('search', 16)}<input class="form-control" id="dScan" autocomplete="off" placeholder="امسح باركود الدواء للتأكد أنه الدواء الصحيح (اختياري)"><span class="muted" id="dScanMsg"></span></div>` : ''}${patientCard(cur.patient)}${pay.ok ? '' : `<div class="alert-box danger">${icon('lock')}<div><strong>لا يمكن صرف الوصفة قبل السداد</strong><br>${esc(pay.text)}</div></div>`}${dx ? `<div class="kv-grid"><div><span>التشخيص</span><b>${esc(dx)}</b></div></div>` : ''}
    <div class="table-wrap"><table class="grid"><thead><tr><th>الدواء</th><th>الجرعة</th><th>المطلوب</th><th>صُرف سابقاً</th><th>المتوفر</th><th>${pending ? 'يُصرف الآن' : 'الصرف'}</th></tr></thead><tbody>${cur.items.map((it, i) => {
      const m = DB.find('medicines', it.med), st = m ? medStatus(m) : { expired: false, out: true }, hits = allergyHits(p, m), rem = Math.max(0, it.qty - it.dispensed);
      const block = !m || st.expired, max = block ? 0 : Math.min(rem, Number(m.qty));
      const short = !!m && !st.expired && Number(m.qty) < rem, noStock = !m || st.expired || Number(m.qty) <= 0;
      const subs = pending && rem > 0 && (short || noStock) ? medSubstitutes(m || it, p) : [];
      const subBox = !(pending && rem > 0 && (short || noStock)) ? '' : (subs.length
        ? `<div class="sub-box"><b>${icon('pill', 14)} بدائل بنفس المادة الفعّالة والتركيز:</b>${subs.map(x => `<div class="sub-row"><span>${esc(x.name)} ${esc(x.strength)} — ${esc(x.form)} <span class="muted">(متوفر ${x.qty})</span>${x.form !== (m || it).form ? ' <span class="badge orange">شكل مختلف</span>' : ''}</span><button class="btn btn-gray btn-sm" type="button" data-sub="${i}" data-m="${x.id}">استبدال</button></div>`).join('')}<div class="muted">يُحاسَب المريض بسعر الدواء الموصوف، ويُبلَّغ الطبيب بالاستبدال.</div></div>`
        : `<div class="sub-box none">لا يوجد بديل متوفر بنفس المادة الفعّالة والتركيز${m && m.generic ? '' : ' (لم تُسجَّل المادة الفعّالة لهذا الدواء في المخزون)'}.</div>`);
      const flags = (hits.length ? `<div class="alert-box danger sm">${icon('alert', 14)}<div>حساسية: ${esc(hits.join('، '))}</div></div>` : '') +
        (st.expired ? `<div class="alert-box danger sm">${icon('alert', 14)}<div>منتهي الصلاحية ${esc(m.expiry)} — لا يُصرف</div></div>` : '') +
        (m && !st.expired && Number(m.qty) < rem ? `<div class="alert-box warn sm">${icon('info', 14)}<div>المتوفر أقل من المطلوب</div></div>` : '') + subBox +
        (it.substituteFor ? `<div class="muted">${icon('undo', 12)} بديل عن ${esc(it.substituteFor.name)} ${esc(it.substituteFor.strength || '')}</div>` : '') +
        (it.lots && it.lots.length ? `<div class="muted">دفعات مصروفة: ${lotsHtml(it.lots)}</div>` : '');
      return `<tr><td><b>${esc(it.name)}</b> ${esc(it.strength)}<div class="muted">${esc(it.note)}</div>${flags}</td><td>${it.units} × ${esc(it.freq)} × ${it.days} يوم</td><td>${it.qty}</td><td>${it.dispensed}</td>
        <td>${m ? m.qty : 0}${m && Number(m.expiredQty) ? `<div class="muted">+${m.expiredQty} منتهية</div>` : ''}</td><td>${pending ? `<input class="form-control" style="width:84px" type="number" min="0" max="${max}" value="${max}" data-i="${i}" ${block || !rem ? 'disabled' : ''}><div class="muted lotplan" data-plan="${i}"></div>` : (it.dispensed + ' / ' + it.qty)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  $('dOk').hidden = !pending; $('dAll').hidden = !pending;
  $('dLabel').hidden = !cur.items.some(x => x.dispensed > 0); $('dLabel').href = 'doselabel.html?id=' + cur.id;
  paintPlans();
  openModal('dModal');
  if (pending) setTimeout(() => $('dScan') && $('dScan').focus(), 60);
}

$('dOk').onclick = () => {
  const rx = DB.find('rx', cur.id), p = DB.find('patients', rx.patient), lines = [];
  if (!CAN_DISP) return;
  const pay = rxPayment(rx);                                     // الدفع قبل الصرف (تحقق نهائي وقت التنفيذ)
  if (!pay.ok) { $('dMsg').textContent = 'لا يمكن الصرف قبل السداد: ' + pay.text; return; }
  for (const inp of document.querySelectorAll('#dBody input[data-i]')) {
    const i = Number(inp.dataset.i), it = rx.items[i], m = DB.find('medicines', it.med), n = Number(inp.value) || 0;
    if (n < 0 || n > it.qty - it.dispensed) { $('dMsg').textContent = 'كمية غير صحيحة للدواء ' + it.name; return markInvalid(inp); }
    if (n > 0 && (!m || n > Number(m.qty))) { $('dMsg').textContent = 'الكمية أكبر من المتوفر: ' + it.name; return markInvalid(inp); }
    if (n > 0 && medStatus(m).expired) { $('dMsg').textContent = 'دواء منتهي الصلاحية: ' + it.name; return markInvalid(inp); }
    lines.push({ i, n, m });
  }
  if (!lines.some(l => l.n > 0)) { $('dMsg').textContent = 'أدخل كمية لصرفها'; return; }
  const hit = lines.find(l => l.n > 0 && allergyHits(p, l.m).length);
  if (hit && $('dOk').dataset.warned !== String(rx.id)) { $('dOk').dataset.warned = rx.id; $('dMsg').textContent = 'تنبيه حساسية: ' + hit.m.name + ' — اضغط «تأكيد الصرف» مرة أخرى للمتابعة بعد التأكد من الطبيب'; return; }
  busyBtn($('dOk'), () => {
    const items = rx.items.map(x => Object.assign({}, x));
    lines.forEach(l => {
      if (l.n <= 0) return;
      const before = Number(l.m.qty), after = before - l.n;
      const t = takeFifo(l.m.id, l.n);                          // الأقدم انتهاءً أولاً، وتُسجَّل الدفعات على بند الوصفة
      items[l.i].dispensed += l.n;
      items[l.i].lots = (items[l.i].lots || []).concat(t.used);
      logStock(l.m, -l.n, 'صرف وصفة #' + rx.id + ' — ' + lotsText(t.used));
      if (before > Number(l.m.min) && after <= Number(l.m.min))
        notify({ to: 'pharmacist', type: 'stock', text: `المخزون منخفض: ${l.m.name} (المتبقي ${after})`, link: 'medicines.html' });
    });
    const all = items.every(x => x.dispensed >= x.qty);
    DB.update('rx', rx.id, { items, status: all ? RX_ST.done : RX_ST.part, dispensedBy: me().fullName, dispensedAt: nowIso() });
    notifyDoctor(rx.doctor, { type: 'rx', text: `${all ? 'تم صرف' : 'صُرفت جزئياً'} الوصفة #${rx.id} للمريض ${nameOf('patients', rx.patient)}`, link: 'visit.html?id=' + rx.visit + '#rx' });
    syncInvoice(rx.visit);
    closeModal('dModal'); render();
    toast(all ? 'تم صرف الوصفة وتحديث الفاتورة' : 'تم الصرف الجزئي وتحديث الفاتورة', 'ok', { ms: 7000, action: 'ملصقات الجرعة', onAction: () => { location.href = 'doselabel.html?id=' + rx.id; } });
  });
};
$('dAll').onclick = () => {                                 // صرف الوصفة كاملة: أقصى كمية متاحة لكل بند ثم تأكيد (فحص الحساسية والسداد يبقيان)
  if (!CAN_DISP) return;
  document.querySelectorAll('#dBody input[data-i]:not([disabled])').forEach(inp => { inp.value = inp.max; });
  paintPlans();
  $('dOk').onclick();
};

/* ---- الصرف السريع: باركود الوصفة (RX12) / باركود الدواء / رقم الوصفة / اسم المريض / اسم الدواء ---- */
const qb = $('qb');
function quickGo() {
  const t = qb.value.trim(); if (!t) return;
  const code = t.replace(/\s+/g, ''), m = /^rx0*(\d+)$/i.exec(code), hint = $('qbHint');
  const openAll = DB.get('rx').filter(r => isRxOpen(r));
  hint.className = 'muted';
  if (m || /^\d{1,6}$/.test(code)) {                         // رقم وصفة
    const r = DB.find('rx', m ? m[1] : code);
    if (r && r.status !== RX_ST.cancel) { qb.value = ''; hint.textContent = ''; return openRx(r.id); }
    if (m) { hint.className = 'muted err'; hint.textContent = 'لا توجد وصفة بهذا الرقم'; return; }
  }
  const med = DB.get('medicines').find(x => x.barcode && x.barcode === code);   // باركود دواء ← أقدم وصفة مفتوحة تحتويه
  if (med) {
    const hits = openAll.filter(r => r.items.some(i => String(i.med) === String(med.id) && i.qty > i.dispensed)).sort((a, b) => a.created.localeCompare(b.created));
    if (!hits.length) { hint.className = 'muted err'; hint.textContent = 'لا توجد وصفة مفتوحة تحتوي ' + med.name; return; }
    q = med.name; $('q').value = q; filter = 'active'; document.querySelectorAll('#seg button').forEach(x => x.classList.toggle('on', x.dataset.f === 'active')); render();
    qb.value = ''; hint.textContent = hits.length > 1 ? hits.length + ' وصفات مفتوحة تحتوي ' + med.name + ' — فُتحت الأقدم' : ''; return openRx(hits[0].id);
  }
  q = t; $('q').value = t; filter = 'all'; document.querySelectorAll('#seg button').forEach(x => x.classList.toggle('on', x.dataset.f === 'all')); render();   // نص حر ← تصفية القائمة
  const found = DB.get('rx').filter(r => r.status !== RX_ST.cancel && norm(nameOf('patients', r.patient) + ' ' + r.id + ' ' + r.items.map(i => i.name).join(' ')).includes(norm(t)));
  const open = found.filter(isRxOpen);
  if (open.length === 1) { qb.value = ''; hint.textContent = ''; return openRx(open[0].id); }
  hint.className = found.length ? 'muted' : 'muted err'; hint.textContent = found.length ? found.length + ' نتيجة' : 'لا نتائج';
}
qb.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); quickGo(); } if (e.key === 'Escape') { qb.value = ''; $('qbHint').textContent = ''; } };
qb.focus();
addEventListener('storage', render);
render();
