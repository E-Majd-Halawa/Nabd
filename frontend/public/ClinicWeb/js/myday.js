buildLayout('myday.html', 'يومي (قائمة الكشف)');
const OWN = ownDoctor();                        // الطبيب يرى مرضاه فقط، المدير يختار الطبيب (عرض فقط)
const CAN_START = can('visit.write');           // بدء الكشف = علاج: للطبيب فقط، لا للمدير
if (OWN == null) { fillDoctors($('mDoc'), { placeholder: 'كل الأطباء' }); $('mDoc').hidden = false; }
$('mDate').value = today();
const docFilter = () => OWN != null ? OWN : $('mDoc').value;
const visitOf = a => DB.get('visits').find(v => String(v.appt) === String(a.id));

async function startVisit(id) {
  if (!CAN_START) return;
  if (!NabdAPI || !NabdAPI.isServer() || !NabdAPI.session()) {
    toast(NabdAPI && NabdAPI.visitErrorText ? NabdAPI.visitErrorText({ status: 0 }) : 'تعذّر الاتصال بالخادم', 'err');
    return;
  }
  const a = DB.find('appointments', id); if (!a || apptInactive(a.status) || refuseCheckIn(a)) return;
  let v;
  try {
    const res = await NabdAPI.request('POST', '/api/visits/start/' + encodeURIComponent(a.id));
    if (res.status === 409) {
      const code = res.data && res.data.code;
      if (code === "visit_exists") {
        // زيارة موجودة بالفعل لهذا الموعد - أحمل الحالة الحالية من الخادم
        const found = NabdAPI.visitForAppointment(a.id);
        if (!found.visit) { toast(NabdAPI.visitErrorText(found.response), 'err'); return; }
        v = found.visit;
      } else {
        toast(NabdAPI.visitErrorText(res), 'err');
        return;
      }
    } else if (res.status >= 200 && res.status < 300 && res.data) {
      v = NabdAPI.mapVisit(res.data);
    } else {
      toast(NabdAPI.visitErrorText(res), 'err');
      return;
    }
  } catch (e) {
    toast(NabdAPI.visitErrorText({ status: 0, data: null, error: e }), 'err');
    return;
  }
  if (!v) return;
  if (a.status === 'محجوز') {
    try {
      DB.update('appointments', a.id, { status: 'تم الحضور' });
    } catch (e) {
      // Visit was created; keep going even if the appointment badge refresh failed.
    }
  }
  // Hydrate the server visits cache so other pages see the new visit immediately.
  NabdAPI.hydrateTable('visits');
  location.href = 'visit.html?id=' + v.id;
}

/* ---------- أدوات الوقت ---------- */
const hm = () => { const n = new Date(); return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
const toMin = t => { const [h, m] = String(t || '0:0').split(':'); return Number(h) * 60 + Number(m || 0); };
const minsSince = iso => iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000)) : null;
const waitCls = m => m < 15 ? 'green' : m < 30 ? 'orange' : 'red';
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const weekStart = ds => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() - (d.getDay() + 1) % 7); return ymd(d); };   // بداية الأسبوع: السبت

/* ---------- خط زمني لمواعيد اليوم ---------- */
function drawTimeline(appts, info, d) {
  const el = $('mdTl'); el.hidden = !appts.length; if (!appts.length) return;
  const isToday = d === today(), now = toMin(hm()); let marked = !isToday;
  const nowLi = `<li class="tl-now"><span class="tl-t">${hm()}</span><span class="tl-dot"></span><span class="tl-b">الآن</span></li>`;
  const li = a => {
    const { v, st } = info(a), arr = minsSince(a.arrivedAt); let k = 'booked', txt = 'لم يحضر بعد';
    if (st === VISIT_ST.done) { k = 'done'; txt = 'تم الكشف' + (v && visitSecs(v) >= 60 ? ' · ' + Math.round(visitSecs(v) / 60) + ' د' : ''); }
    else if (st === VISIT_ST.run) { k = 'run'; txt = 'قيد الكشف · ' + Math.floor(visitSecs(v) / 60) + ' د'; }
    else if (st === 'waiting') { k = 'wait'; txt = arr != null ? 'ينتظر منذ ' + arr + ' د' : 'حضر وينتظر'; }
    else if (isToday && toMin(a.time) < now - 5) { k = 'late'; txt = 'متأخر عن موعده ' + (now - toMin(a.time)) + ' د'; }
    return `<li class="tl-${k}"><span class="tl-t">${esc(a.time)}</span><span class="tl-dot"></span><span class="tl-b"><b>${esc(nameOf('patients', a.patient))}</b><small>${esc(txt)}</small></span></li>`;
  };
  const out = [];
  appts.forEach(a => { if (!marked && a.time > hm()) { out.push(nowLi); marked = true; } out.push(li(a)); });
  if (!marked) out.push(nowLi);
  el.innerHTML = `<h3>${icon('clock')} خط اليوم الزمني</h3><ol class="tl-list">${out.join('')}</ol>`;
}

/* ---------- لم يُتابَع: طُلب لهم موعد متابعة ولم يحجزوا ---------- */
function drawFollow(df) {
  const el = $('mdFollow'), td = today(), lim = new Date(); lim.setDate(lim.getDate() - 60);
  const appts = DB.get('appointments'), seen = new Map();
  DB.get('visits').filter(v => v.followUp && v.status === VISIT_ST.done && v.followUp >= ymd(lim) && (OWN == null || String(v.doctor) === OWN) && (!df || String(v.doctor) === String(df)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id).forEach(v => { if (!seen.has(String(v.patient))) seen.set(String(v.patient), v); });
  const list = [...seen.values()].filter(v => !appts.some(a => String(a.patient) === String(v.patient) && !apptInactive(a.status) && a.date > v.date))
    .sort((a, b) => a.followUp.localeCompare(b.followUp));
  el.hidden = !list.length; if (!list.length) return;
  const days = f => Math.round((new Date(f) - new Date(td)) / 864e5);
  el.innerHTML = `<div class="toolbar" style="margin:0 0 8px"><h3 style="margin:0">${icon('bell')} لم يُتابَع <span class="badge ${list.some(v => v.followUp < td) ? 'red' : 'orange'}">${list.length}</span></h3><span class="grow"></span><a class="btn btn-gray btn-sm" href="appointments.html#followup">حجز المتابعات</a></div>
    <div class="muted" style="margin-bottom:8px">طُلب لهم موعد متابعة ولم يُحجز لهم موعد بعد</div>
    <div class="fu-list">${list.slice(0, 6).map(v => { const n = days(v.followUp);
      return `<div class="fu-item"><div><b>${esc(nameOf('patients', v.patient))}</b><small>${esc(v.diagnosis || '—')} · كشف ${esc(v.date)}</small></div>
        <span class="badge ${n < 0 ? 'red' : n <= 3 ? 'orange' : 'blue'}">${n < 0 ? 'متأخر ' + (-n) + ' يوم' : n === 0 ? 'اليوم' : 'بعد ' + n + ' يوم'} · ${esc(v.followUp)}</span></div>`; }).join('')}${list.length > 6 ? `<div class="muted">+${list.length - 6} أخرى</div>` : ''}</div>`;
}

/* ---------- متوسط مدة الكشف أسبوعياً (آخر 8 أسابيع) ---------- */
function drawStats(df) {
  const weeks = [], cur = new Date(weekStart(today()) + 'T00:00:00');
  for (let i = 7; i >= 0; i--) { const d = new Date(cur); d.setDate(d.getDate() - 7 * i); weeks.push({ k: ymd(d), s: [] }); }
  const idx = new Map(weeks.map((w, i) => [w.k, i]));
  DB.get('visits').filter(v => v.status === VISIT_ST.done && (OWN == null || String(v.doctor) === OWN) && (!df || String(v.doctor) === String(df))).forEach(v => {
    const i = idx.get(weekStart(v.date)), s = visitSecs(v); if (i != null && s >= 60) weeks[i].s.push(s);
  });
  const avg = w => w.s.length ? w.s.reduce((a, b) => a + b, 0) / w.s.length / 60 : null, all = weeks.flatMap(w => w.s);
  const a = weeks.map(avg), mx = Math.max(1, ...a.filter(x => x != null)), t = a[7], p = a[6];
  const head = all.length ? `هذا الأسبوع: <b>${t != null ? Math.round(t) + ' د' : '—'}</b>${t != null && p != null ? ` <span class="badge ${t > p + 1 ? 'orange' : t < p - 1 ? 'green' : 'blue'}">${t > p + 1 ? '▲ +' : t < p - 1 ? '▼ ' : '≈ '}${Math.round(t - p)} د عن الأسبوع الماضي</span>` : ''} · المعدل العام: <b>${Math.round(all.reduce((x, y) => x + y, 0) / all.length / 60)} د</b> في ${all.length} كشف` : 'لا توجد بيانات كافية بعد — تُحسب المدة من بدء الكشف حتى إنهائه.';
  $('mdStats').innerHTML = `<h3>${icon('activity')} متوسط مدة الكشف أسبوعياً</h3><div class="muted" style="margin-bottom:10px">${head}</div>
    <div class="wk-bars">${weeks.map((w, i) => `<div class="wk${i === 7 ? ' cur' : ''}" title="${w.s.length} كشف"><span class="wk-v">${a[i] != null ? Math.round(a[i]) : ''}</span><div class="wk-bar"><i style="height:${a[i] != null ? Math.max(6, a[i] / mx * 100) : 0}%"></i></div><span class="wk-n">${w.s.length ? w.s.length + ' كشف' : '—'}</span><span class="wk-d">${w.k.slice(8)}/${w.k.slice(5, 7)}</span></div>`).join('')}</div>
    <div class="muted" style="margin-top:6px;font-size:12px">الدقائق لكل أسبوع (يبدأ السبت). لا تُحتسب الكشوف الأقصر من دقيقة.</div>`;
}

function render() {
  const d = $('mDate').value || today(), df = docFilter();
  const appts = DB.get('appointments').filter(a => a.date === d && !apptInactive(a.status) && (!df || String(a.doctor) === String(df)))
    .sort((a, b) => a.time.localeCompare(b.time));
  const info = a => { const v = visitOf(a); return { v, st: v ? v.status : (a.status === 'تم الحضور' ? 'waiting' : 'booked') }; };
  const wait = appts.filter(a => info(a).st === 'waiting').length;
  const run = appts.filter(a => info(a).st === VISIT_ST.run).length;
  const done = appts.filter(a => info(a).st === VISIT_ST.done).length;
  const mine = DB.get('labreqs').filter(r => r.status === LAB_ST.done && !r.seen && (OWN == null || String(r.doctor) === OWN));
  $('stats').innerHTML = [['في الانتظار', wait, 'clock'], ['قيد الكشف', run, 'activity'], ['تم كشفهم', done, 'check'], ['نتائج جديدة', mine.length, 'flask']]
    .map(c => `<div class="stat"><span class="ic">${icon(c[2])}</span><div class="n">${c[1]}</div><div class="l">${c[0]}</div></div>`).join('');

  // التالي في الطابور (ليوم اليوم فقط)
  $('nextCard').hidden = d !== today();
  if (d === today()) $('nextCard').innerHTML = nextQueueHtml(queueState(df || null, d), CAN_START);
  drawTimeline(appts, a => info(a), d); drawFollow(df || null); drawStats(df || null);
  $('rows').innerHTML = appts.length ? appts.map(a => {
    const { v, st } = info(a);
    const p = DB.find('patients', a.patient);
    const stBadge = v ? `<span class="badge ${v.status === VISIT_ST.done ? 'green' : 'orange'}">${esc(v.status)}</span>` : '<span class="badge">لم يبدأ</span>';
    const apBadge = a.status === 'تم الحضور' ? '<span class="badge green">حضر</span>' : '<span class="badge blue">لم يحضر بعد</span>';
    const isToday = a.date === today(), arr = minsSince(a.arrivedAt);
    const waitC = st === 'waiting' ? (arr != null ? `<span class="badge ${waitCls(arr)}">${icon('clock', 12)} ${arr} د</span>` : '<span class="muted">—</span>')
      : st === VISIT_ST.run ? `<span class="badge orange">${icon('play', 12)} ${Math.floor(visitSecs(v) / 60)} د</span>`
      : st === VISIT_ST.done && visitSecs(v) >= 60 ? `<span class="muted">${Math.round(visitSecs(v) / 60)} د</span>` : '<span class="muted">—</span>';
    let act;
    if (v) act = `<a class="btn btn-primary btn-sm" href="visit.html?id=${v.id}">${icon(v.status === VISIT_ST.done ? 'eye' : 'play')} ${v.status === VISIT_ST.done ? 'عرض' : 'متابعة الكشف'}</a>`;
    else if (!CAN_START) act = '';
    else act = `<button class="btn btn-success btn-sm" data-start="${a.id}" ${isToday ? '' : 'disabled title="يمكن بدء الكشف في يوم الموعد فقط"'}>${icon('play')} بدء الكشف</button>`;
    return `<tr><td>${esc(a.time)}</td><td>${esc(nameOf('patients', a.patient))}${p && p.allergies ? ` <span class="badge red" title="حساسية مسجّلة">${icon('alert', 12)} حساسية</span>` : ''}</td>
      <td>${esc(nameOf('doctors', a.doctor))}</td><td>${apBadge}</td><td>${stBadge}</td><td>${waitC}</td><td>${act}</td></tr>`;
  }).join('') : emptyRow(7, 'clipboard', 'لا يوجد مرضى في هذا اليوم', 'تُحجز المواعيد من شاشة المواعيد', '', '');

  $('resCard').hidden = !mine.length;
  $('resRows').innerHTML = mine.map(r => `<tr><td>${r.id}</td><td>${esc(nameOf('patients', r.patient))}</td><td>${esc(r.items.map(i => i.name).join('، '))}</td>
    <td>${r.doneAt ? esc(timeText(r.doneAt)) : ''}</td><td><a class="btn btn-primary btn-sm" href="visit.html?id=${r.visit}#lab">${icon('eye')} عرض النتائج</a></td></tr>`).join('');
  // مهام اليوم والمتأخرة للطبيب (من لوحة مهامي)
  const tk = OWN == null ? [] : DB.get('doctasks').filter(t => String(t.doctor) === OWN && !t.done && t.due && t.due <= today()).sort((a, b) => a.due.localeCompare(b.due));
  $('mdTasks').hidden = !tk.length;
  $('mdTasks').innerHTML = tk.length ? `<div class="toolbar" style="margin:0"><h3 style="margin:0">${icon('list')} مهامي اليوم <span class="badge ${tk.some(t => t.due < today()) ? 'red' : 'blue'}">${tk.length}</span></h3><span class="grow"></span><a class="btn btn-gray btn-sm" href="tasks.html">كل المهام والملاحظات</a></div>
    <div class="md-tasks">${tk.slice(0, 6).map(t => `<div class="md-task"><button type="button" class="tk-check" data-tk="${t.id}" role="checkbox" aria-checked="false" aria-label="إنجاز"></button><span class="tk-t">${esc(t.title)}</span>${t.due < today() ? '<span class="badge red">متأخرة</span>' : ''}${t.patient ? `<span class="badge blue">${esc(nameOf('patients', t.patient))}</span>` : ''}</div>`).join('')}${tk.length > 6 ? `<div class="muted">+${tk.length - 6} أخرى</div>` : ''}</div>` : '';
  hydrateIcons();
}
$('mdTasks').onclick = e => { const b = e.target.closest('[data-tk]'); if (b) { DB.update('doctasks', b.dataset.tk, { done: true, doneAt: nowIso() }); render(); } };
$('mDate').onchange = $('mDoc').onchange = render;
$('rows').onclick = $('nextCard').onclick = e => { const b = e.target.closest('[data-start]'); if (b) startVisit(b.dataset.start); };
addEventListener('storage', render);
render();
setInterval(() => { if ($('mDate').value === today() && !document.hidden) render(); }, 30000);   // تحديث عدّادات الانتظار
