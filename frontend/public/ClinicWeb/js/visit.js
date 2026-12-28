buildLayout('myday.html', 'الكشف');
const VID = new URLSearchParams(location.search).get('id');
/* الزيارة من الخادم فقط (server mode) — لا دمج مع الكاش المحلي ولا رجوع إليه */
let V = null;
const OWN = ownDoctor();
function withVisitDate(v) {
  if (v && !v.date && v.appt) {
    const appt = DB.find('appointments', v.appt);
    if (appt && appt.date) v.date = appt.date;
  }
  return v;
}
async function loadVisitFromServer() {
  if (!NabdAPI || !NabdAPI.isServer() || !NabdAPI.session()) {
    return { status: 0, data: null };
  }
  if (!VID) return { status: 400, data: { code: 'validation_failed' } };
  try {
    const res = await NabdAPI.request('GET', '/api/visits/' + encodeURIComponent(VID));
    if (res.status >= 200 && res.status < 300 && res.data) {
      V = withVisitDate(NabdAPI.mapVisit(res.data));
      return null;
    }
    return res;
  } catch (e) {
    return { status: 0, data: null, error: e };
  }
}
const W = can('visit.write');
const pat = () => DB.find('patients', V.patient);
const locked = () => !W || V.status === VISIT_ST.done;
const draftKey = k => 'clinic_draft_' + k + '_' + VID;
const load = (k, d) => { try { return JSON.parse(sessionStorage.getItem(draftKey(k))) || d; } catch (e) { return d; } };
const keep = (k, v) => { try { sessionStorage.setItem(draftKey(k), JSON.stringify(v)); } catch (e) { } };
let rxDraft = load('rx', []), labSel = load('lab', []);
async function initVisit() {
  const err = await loadVisitFromServer();
  if (!V) {
    const msg = NabdAPI && NabdAPI.visitErrorText
      ? NabdAPI.visitErrorText(err)
      : 'تعذّر تحميل الزيارة من الخادم';
    $('content').innerHTML = `<div class="card"><div class="msg err">${esc(msg)}</div><div class="actions"><a class="btn btn-gray" href="myday.html">رجوع</a></div></div>`;
    toast(msg, 'err');
    return;
  }
  drawAll();
  const h = location.hash.slice(1);
  if (['rx', 'lab', 'doc', 'hist'].includes(h)) showTab(h);
}

/* ---------- الهيكل ---------- */
$('content').innerHTML = `
  <div class="card" id="vHead"></div>
  <div id="vSum"></div>
  <div class="view-bar"><div class="seg" id="tabs" role="tablist">
    <button type="button" data-tab="exam" class="on">${icon('stethoscope')} الكشف</button>
    <button type="button" data-tab="rx">${icon('pill')} الوصفة <span class="tab-n" id="nRx"></span></button>
    <button type="button" data-tab="lab">${icon('flask')} طلب الفحص <span class="tab-n" id="nLab"></span></button>
    <button type="button" data-tab="doc">${icon('file-text')} شهادات وتقارير <span class="tab-n" id="nDoc"></span></button>
    <button type="button" data-tab="hist">${icon('clock')} السجل</button></div></div>
  <section id="tab-exam"></section><section id="tab-rx" hidden></section><section id="tab-lab" hidden></section><section id="tab-doc" hidden></section><section id="tab-hist" hidden></section>`;

function showTab(t) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  ['exam', 'rx', 'lab', 'doc', 'hist'].forEach(x => $('tab-' + x).hidden = x !== t);
  if (t !== 'exam') stopMic();
  if (t !== 'exam' && !locked()) saveExam(true);
  if (t === 'rx') drawRx();                          // تُحدَّث المقترحات بحسب التشخيص الحالي
  if (t === 'doc') drawDocs();                       // يُعاد الرسم ليأخذ التشخيص والأدوية الحالية في الملخص
  history.replaceState(null, '', '#' + t);
}
$('tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); };

/* ---------- الرأس ---------- */
async function drawHead() {
  if (!V) return;
  const doc = nameOf('doctors', V.doctor);
  $('vHead').innerHTML = `<div class="vh">
    <div class="vh-pt">${patientHead(V.patient)}</div>
    <div class="vh-meta"><div><span>الطبيب</span><b>${esc(doc)}</b></div><div><span>التاريخ</span><b>${esc(V.date)}</b></div>
      <div><span>مدة الكشف</span><b id="vTimer" class="${V.status === VISIT_ST.done ? '' : 'vt-run'}">${fmtClock(visitSecs(V))}</b></div>
      <div><span>الحالة</span><span class="badge ${V.status === VISIT_ST.done ? 'green' : 'orange'}">${esc(V.status)}</span></div></div>
    <div class="actions" style="margin:0">
      ${W && V.status !== VISIT_ST.done ? `<button class="btn btn-primary" id="saveBtn" type="button">${icon('check')} حفظ</button><button class="btn btn-success" id="finishBtn" type="button">${icon('check')} إنهاء الكشف</button>` : ''}
      ${W && V.status === VISIT_ST.done ? `<button class="btn btn-warn" id="reopenBtn" type="button">${icon('undo')} إعادة فتح الكشف</button>` : ''}
      ${can('tasks') ? `<a class="btn btn-gray" href="tasks.html?patient=${V.patient}">${icon('list')} مهمة / ملاحظة</a>` : ''}
      ${can('timeline') ? `<a class="btn btn-gray" href="timeline.html?id=${V.patient}">${icon('clock')} الخط الزمني</a>` : ''}
      <a class="btn btn-gray" href="myday.html">رجوع</a></div></div>`;
  if ($('saveBtn')) $('saveBtn').onclick = () => busyBtn($('saveBtn'), () => { saveExam(false); });
  if ($('finishBtn')) $('finishBtn').onclick = finishVisit;
  if ($('reopenBtn')) $('reopenBtn').onclick = reopenVisit;
  hydrateIcons($('vHead'));
}

/* ---------- شريط ملخص المريض ---------- */
const pvisits = () => DB.get('visits').filter(v => String(v.patient) === String(V.patient) && (OWN == null || String(v.doctor) === OWN));
const visitKey = v => String(v.date) + String(1e6 + Number(v.id));
function daysAgo(d) {
  const n = Math.round((new Date(today()) - new Date(d)) / 864e5);
  return n <= 0 ? 'اليوم' : n === 1 ? 'أمس' : n < 31 ? 'قبل ' + n + ' يوم' : n < 365 ? 'قبل ' + Math.round(n / 30) + ' شهر' : 'قبل ' + Math.round(n / 365) + ' سنة';
}
function drawSummary() {
  const p = pat(); if (!p) return $('vSum').innerHTML = '';
  const ok = k => fieldAllowed('patient', k), dxOk = fieldAllowed('visit', 'diagnosis');
  const prev = pvisits().filter(v => String(v.id) !== String(VID) && String(v.date) <= String(V.date)).sort((a, b) => visitKey(b).localeCompare(visitKey(a)))[0];
  const rx = DB.get('rx').filter(r => String(r.patient) === String(V.patient) && String(r.visit) !== String(VID) && r.status !== RX_ST.cancel && (OWN == null || String(r.doctor) === OWN))
    .sort((a, b) => String(b.created).localeCompare(String(a.created)))[0];
  const c = (l, h, cls) => `<div class="sm-c ${cls || ''}"><span>${l}</span>${h}</div>`, none = t => `<b class="muted">${t}</b>`;
  const names = rx ? rx.items.map(i => i.name + (i.strength ? ' ' + i.strength : '')) : [];
  $('vSum').innerHTML = `<div class="sum-bar">
    ${ok('birth') && p.birth ? c('العمر', `<b>${esc(ageText(p.birth))}</b>${ok('gender') && p.gender ? `<em>${esc(p.gender)}</em>` : ''}`) : ''}
    ${ok('allergies') ? c('الحساسية', p.allergies ? `<b>${icon('alert', 14)} ${esc(p.allergies)}</b>` : none('لا توجد مسجّلة'), p.allergies ? 'bad' : '') : ''}
    ${ok('chronic') ? c('الأمراض المزمنة', p.chronic ? `<b>${esc(p.chronic)}</b>` : none('لا يوجد'), p.chronic ? 'warn' : '') : ''}
    ${dxOk ? c('آخر زيارة', prev ? `<b>${esc(prev.date)} <small>${daysAgo(prev.date)}</small></b><em>${esc(prev.diagnosis || 'بدون تشخيص')}</em>` : none('زيارة أولى')) : ''}
    ${dxOk ? c('آخر وصفة', rx ? `<b>${esc(rx.date)} <small>${daysAgo(rx.date)}</small></b><em>${esc(names.slice(0, 3).join('، ') + (names.length > 3 ? ' +' + (names.length - 3) : ''))}</em>` : none('لا توجد')) : ''}
  </div>`;
  hydrateIcons($('vSum'));
}

/* ---------- العلامات الحيوية: BMI + الرسم البياني ---------- */
const num = x => { const n = parseFloat(String(x == null ? '' : x).replace(',', '.')); return isFinite(n) ? n : null; };
const bpOf = s => { const m = String(s || '').match(/(\d{2,3})\s*[\/\\-]\s*(\d{2,3})/); return m ? [+m[1], +m[2]] : null; };
const bmiOf = (w, h) => w && h ? Math.round(w / ((h / 100) ** 2) * 10) / 10 : null;
const bmiLabel = b => b >= 30 ? 'سمنة' : b >= 25 ? 'زيادة وزن' : b < 18.5 ? 'نحافة' : 'طبيعي';
const ST_TXT = { hi: 'مرتفع', warn: 'تنبيه', lo: 'منخفض', '': 'طبيعي' };
// get: القيم من صف العلامات | st: حالة القراءة (hi مرتفع، warn تنبيه، lo منخفض) | band: المدى الطبيعي المظلَّل
const METRICS = {
  bp: { label: 'الضغط', unit: 'mmHg', get: r => r.bp, fmt: v => v.join('/'), band: [90, 120], st: v => v[0] >= 140 || v[1] >= 90 ? 'hi' : v[0] >= 130 || v[1] >= 80 ? 'warn' : v[0] < 90 || v[1] < 60 ? 'lo' : '' },
  weight: { label: 'الوزن', unit: 'كغ', get: r => r.w != null ? [r.w] : null, fmt: v => v[0], st: (v, prev) => prev && Math.abs(v[0] - prev[0]) / prev[0] >= 0.05 ? 'warn' : '' },
  temp: { label: 'الحرارة', unit: '°C', get: r => r.t != null ? [r.t] : null, fmt: v => v[0], band: [36.1, 37.4], st: v => v[0] >= 38 ? 'hi' : v[0] >= 37.5 ? 'warn' : v[0] < 35.5 ? 'lo' : '' },
  bmi: { label: 'BMI', unit: 'كغ/م²', get: r => r.bmi != null ? [r.bmi] : null, fmt: v => v[0], band: [18.5, 24.9], st: v => v[0] >= 30 ? 'hi' : v[0] >= 25 ? 'warn' : v[0] < 18.5 ? 'lo' : '' }
};
let chartMetric = 'bp';
function vitalsSeries() {
  const p = pat(), adult = !p || !p.birth || (new Date(V.date) - new Date(p.birth)) / 315576e5 >= 18;   // الطول يُنقل من زيارة سابقة للبالغين فقط
  const rows = pvisits().filter(v => String(v.id) !== String(VID) && v.vitals).map(v => ({ date: v.date, id: v.id, vt: v.vitals }));
  const live = {}; ['bp', 'temp', 'weight', 'height'].forEach(k => live[k] = $('vt_' + k) ? $('vt_' + k).value : (V.vitals || {})[k]);
  rows.push({ date: V.date, id: V.id, vt: live, cur: true });
  rows.sort((a, b) => visitKey(a).localeCompare(visitKey(b)));
  let h = null;
  rows.forEach(r => {
    const own = num(r.vt.height); if (own) h = own; else if (!adult) h = null;
    r.hOld = !own && !!h; r.bp = bpOf(r.vt.bp); r.t = num(r.vt.temp); r.w = num(r.vt.weight); r.bmi = bmiOf(r.w, own || h);
  });
  return rows;
}
function updBmi() {
  const el = $('vt_bmi'); if (!el) return;
  const r = vitalsSeries().find(x => x.cur), p = pat(), adult = !p || !p.birth || (new Date(V.date) - new Date(p.birth)) / 315576e5 >= 18;
  if (!r || r.bmi == null) { el.className = 'bmi-box'; el.textContent = r && r.w && !num(r.vt.height) ? 'أدخل الطول' : '—'; return; }
  const s = adult ? METRICS.bmi.st([r.bmi]) : '';
  el.className = 'bmi-box st-' + (s || 'ok');
  el.textContent = r.bmi + (adult ? ' · ' + bmiLabel(r.bmi) : ' · للأطفال يُقيَّم بالمئينات') + (r.hOld ? ' (طول من زيارة سابقة)' : '');
}
const ST_COL = { hi: 'var(--danger)', warn: 'var(--warn)', lo: '#3b82f6', '': 'var(--success)' };
function drawChart() {
  const el = $('vChart'); if (!el) return;
  const M = METRICS[chartMetric], pts = [];
  vitalsSeries().forEach(r => { const v = M.get(r); if (v) pts.push({ r, v, st: M.st(v, pts.length ? pts[pts.length - 1].v : null) }); });
  const P = pts.slice(-12);
  if (!P.length) return el.innerHTML = `<div class="np-empty">لا توجد قراءات ${M.label} مسجّلة بعد</div>`;
  const W = 640, H = 220, L = 46, R = 18, T = 26, B = 30, n = P.length, lines = P[0].v.length;
  const all = P.flatMap(x => x.v).concat(M.band || []), lo0 = Math.min(...all), hi0 = Math.max(...all), pad = (hi0 - lo0 || 1) * 0.12, lo = lo0 - pad, hi = hi0 + pad;
  const X = i => n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const round = v => Math.round(v * 10) / 10;
  const grid = [0, 1, 2, 3].map(i => { const v = lo + (hi - lo) * i / 3; return `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--border)" stroke-dasharray="3 4"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${round(v)}</text>`; }).join('');
  const band = M.band ? `<rect x="${L}" width="${W - L - R}" y="${Y(M.band[1])}" height="${Math.max(0, Y(M.band[0]) - Y(M.band[1]))}" fill="var(--success)" opacity=".12"/>` : '';
  const path = li => n > 1 ? `<polyline fill="none" stroke="${li ? 'var(--muted)' : 'var(--primary)'}" stroke-width="2" ${li ? 'stroke-dasharray="5 4"' : ''} points="${P.map((x, i) => X(i) + ',' + Y(x.v[li])).join(' ')}"/>` : '';
  const dots = P.map((x, i) => x.v.map((v, li) => `<circle cx="${X(i)}" cy="${Y(v)}" r="${x.r.cur ? 6 : 4.5}" fill="${li ? 'var(--card)' : ST_COL[x.st]}" stroke="${ST_COL[x.st]}" stroke-width="2"><title>${esc(x.r.date + ' — ' + M.fmt(x.v) + ' ' + M.unit + ' (' + ST_TXT[x.st] + ')')}</title></circle>`).join('')
    + `<text x="${X(i)}" y="${Y(Math.max(...x.v)) - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="${x.st ? ST_COL[x.st] : 'var(--text)'}">${esc(M.fmt(x.v))}</text>`
    + `<text x="${X(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="var(--muted)">${x.r.date.slice(8)}/${x.r.date.slice(5, 7)}${x.r.cur ? ' •' : ''}</text>`).join('');
  const last = P[P.length - 1];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="vt-svg" role="img" aria-label="${esc(M.label)}">${band}${grid}${[...Array(lines).keys()].map(path).join('')}${dots}</svg>
    <div class="vt-legend"><span><i style="background:${ST_COL['']}"></i>طبيعي</span><span><i style="background:${ST_COL.warn}"></i>تنبيه</span><span><i style="background:${ST_COL.hi}"></i>مرتفع</span><span><i style="background:${ST_COL.lo}"></i>منخفض</span>
    ${lines > 1 ? '<span>— الانقباضي &nbsp;┄ الانبساطي</span>' : ''}<span class="grow"></span><b>${esc(M.label)}: ${esc(M.fmt(last.v))} ${esc(M.unit)} — ${ST_TXT[last.st]}</b>${M.band ? `<small>المدى الطبيعي ${M.band[0]}–${M.band[1]}${chartMetric === 'bp' ? ' (انقباضي)' : ''}</small>` : ''}</div>`;
}

/* ---------- الأدوية المفضلة والمقترحة ---------- */
let sugList = [];
const favs = () => DB.get('rxfavs').filter(f => String(f.doctor) === String(V.doctor));
const favLabel = f => (f.name + ' ' + (f.strength || '')).trim();
const favKey = f => norm(f.name + '|' + (f.strength || ''));
const doseText = f => `${f.units || 1} × ${f.freq} — ${f.days} يوم`;
function saveFav(l) {                               // نفس الدواء يحدّث جرعته بدل التكرار
  const d = { name: l.name, strength: l.strength || '', units: l.units, freq: l.freq, days: l.days, qty: l.qty, note: l.note || '' };
  const old = favs().find(f => favKey(f) === favKey(d));
  if (old) DB.update('rxfavs', old.id, d); else DB.insert('rxfavs', Object.assign({ doctor: Number(V.doctor) }, d));
  return !!old;
}
const dxTok = s => norm(s).split(/[\s,،؛;.+\/\-]+/).filter(w => w.length > 2);
function sameDx(a, b) {
  const x = norm(a), y = norm(b); if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const A = dxTok(a), B = dxTok(b); if (!A.length || !B.length) return false;
  return A.filter(w => B.includes(w)).length / Math.min(A.length, B.length) >= 0.6;
}
function rxSuggestions() {                           // أكثر ما وصفه هذا الطبيب لتشخيص مماثل (جرعته الأحدث)
  const dx = ($('ex_diagnosis') ? $('ex_diagnosis').value : V.diagnosis) || '';
  if (!norm(dx)) return { dx: '', list: [] };
  const vis = new Set(DB.get('visits').filter(v => String(v.id) !== String(VID) && String(v.doctor) === String(V.doctor) && sameDx(v.diagnosis, dx)).map(v => String(v.id)));
  const agg = new Map();
  DB.get('rx').filter(r => vis.has(String(r.visit)) && r.status !== RX_ST.cancel).sort((a, b) => String(b.created).localeCompare(String(a.created))).forEach(r => r.items.forEach(i => {
    const k = favKey(i), a = agg.get(k); if (a) a.n++; else agg.set(k, { n: 1, last: r.created, it: i });
  }));
  return { dx: dx.trim(), list: [...agg.values()].sort((a, b) => b.n - a.n || String(b.last).localeCompare(String(a.last))).slice(0, 6) };
}

/* ---------- إملاء صوتي (Web Speech API — Chrome/Edge/Safari؛ يتطلب https أو localhost وإذن الميكروفون) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC_SVG = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>';
const mic = id => SR && !locked() ? `<button type="button" class="mic" data-mic="${id}" title="إملاء صوتي: اضغط للبدء وللإيقاف" aria-label="إملاء صوتي" aria-pressed="false">${MIC_SVG}</button>` : '';
let rec = null, recBtn = null;
function stopMic() { if (rec) { try { rec.stop(); } catch (e) { } } }
function startMic(btn) {
  const ta = $(btn.dataset.mic); if (!SR || !ta || ta.disabled) return;
  if (rec && recBtn === btn) return stopMic();
  stopMic();
  const r = new SR(), base = ta.value; let fin = '', retry = false;
  r.lang = 'ar-PS'; r.continuous = true; r.interimResults = true;
  const put = it => { ta.value = base + (base && !/\s$/.test(base) ? ' ' : '') + fin + it; };
  r.onresult = e => { let it = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t.trim() + ' '; else it += t; } put(it); };
  r.onerror = e => {
    if (e.error === 'language-not-supported' && !retry) retry = true;
    else if (e.error !== 'aborted' && e.error !== 'no-speech') toast(/not-allowed/.test(e.error) ? 'اسمح للمتصفح باستخدام الميكروفون من شريط العنوان' : 'تعذّر الإملاء الصوتي (' + e.error + ')', 'err');
  };
  r.onend = () => {
    if (retry) { retry = false; r.lang = 'ar-SA'; try { r.start(); return; } catch (e) { } }
    put(''); ta.value = ta.value.trim(); ta.dispatchEvent(new Event('input', { bubbles: true }));
    btn.classList.remove('rec'); btn.setAttribute('aria-pressed', 'false'); if (rec === r) rec = recBtn = null;
  };
  try { r.start(); } catch (e) { return toast('تعذّر تشغيل الميكروفون', 'err'); }
  rec = r; recBtn = btn; btn.classList.add('rec'); btn.setAttribute('aria-pressed', 'true'); ta.focus();
}

/* ---------- 1) الكشف ---------- */
function drawExam() {
  stopMic();
  const v = V, vt = v.vitals || {}, d = locked() ? 'disabled' : '', p = pat();
  const vf = (k, l, ph, type) => `<div class="form-group"><label for="vt_${k}">${l}</label><input class="form-control" id="vt_${k}" type="${type || 'number'}" step="any" placeholder="${ph}" value="${esc(vt[k] || '')}" ${d}></div>`;
  $('tab-exam').innerHTML = `
    ${locked() ? '' : `<div class="card tpl-bar"><h3>${icon('file-text')} قوالب التشخيص</h3><div class="tpl-row">
      <select class="form-control" id="dxSel">${'<option value="">-- اختر قالباً جاهزاً --</option>' + TPL.list('dx').map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select>
      <button class="btn btn-primary" id="dxApply" type="button">${icon('check')} تطبيق</button>
      <span class="tpl-sep"></span>
      <input class="form-control" id="dxName" placeholder="اسم قالب جديد من هذا الكشف" maxlength="60">
      <button class="btn btn-gray" id="dxSave" type="button">${icon('plus')} حفظ كقالب</button></div>
      <div class="tpl-hint">يُضاف نص القالب إلى الحقول دون مسح ما كتبته. عدّل النص بعد التطبيق كما تشاء.</div>${TPL.list('dx').length ? '' : '<div class="tpl-empty">لا توجد قوالب خاصة بك بعد. احفظ هذا الكشف كقالب، أو انسخ من <a href="templates.html">مكتبة العيادة</a>.</div>'}</div>`}
    <div class="card"><h3>العلامات الحيوية</h3><div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      ${vf('bp', 'الضغط', '120/80', 'text')}${vf('pulse', 'النبض (د)', '72')}${vf('temp', 'الحرارة °C', '36.8')}${vf('weight', 'الوزن (كغ)', '70')}${vf('spo2', 'الأكسجة %', '98')}${vf('height', 'الطول (سم)', '170')}
      <div class="form-group"><label>BMI (تلقائي)</label><div class="bmi-box" id="vt_bmi">—</div></div></div></div>
    <div class="card"><h3>اتجاه العلامات الحيوية عبر الزيارات</h3>
      <div class="seg" id="chTabs" style="margin-bottom:10px">${Object.keys(METRICS).map(k => `<button type="button" data-m="${k}" class="${chartMetric === k ? 'on' : ''}">${METRICS[k].label}</button>`).join('')}</div>
      <div id="vChart" dir="ltr"></div></div>
    <div class="card"><h3>الفحص السريري</h3><div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">
      <div class="form-group"><label>الشكوى الرئيسية ${mic('ex_complaint')}</label><textarea class="form-control" id="ex_complaint" ${d}>${esc(v.complaint)}</textarea></div>
      <div class="form-group"><label>التاريخ المرضي / الفحص ${mic('ex_history')}</label><textarea class="form-control" id="ex_history" ${d}>${esc(v.history)}</textarea></div>
      <div class="form-group"><label>التشخيص <span class="req">*</span></label><textarea class="form-control" id="ex_diagnosis" ${d}>${esc(v.diagnosis)}</textarea></div>
      <div class="form-group"><label>ملاحظات الطبيب ${mic('ex_notes')}</label><textarea class="form-control" id="ex_notes" ${d}>${esc(v.notes)}</textarea></div>
      <div class="form-group"><label>حساسية المريض (تُحدَّث في ملفه)</label><input class="form-control" id="ex_allergies" value="${esc(p ? p.allergies : '')}" placeholder="مثال: بنسلين، أسبرين" ${d}></div>
      ${fieldAllowed('patient', 'chronic') ? `<div class="form-group"><label>الأمراض المزمنة (تُحدَّث في ملفه)</label><input class="form-control" id="ex_chronic" value="${esc(p ? p.chronic : '')}" placeholder="مثال: سكري، ضغط، ربو" ${d}></div>` : ''}
      <div class="form-group"><label>موعد المتابعة</label><input class="form-control" id="ex_followUp" type="date" value="${esc(v.followUp)}" ${d}></div>
    </div><div class="msg" id="exMsg"></div></div>`;
  updBmi(); drawChart();
  $('tab-exam').onclick = e => { const b = e.target.closest('[data-mic]'); if (b) startMic(b); };
  $('chTabs').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; chartMetric = b.dataset.m; document.querySelectorAll('#chTabs button').forEach(x => x.classList.toggle('on', x === b)); drawChart(); };
  $('tab-exam').oninput = e => { if (/^vt_/.test(e.target.id)) { updBmi(); drawChart(); } };
  if ($('dxApply')) {
    $('dxApply').onclick = () => {
      const t = DB.find('dxtemplates', $('dxSel').value);
      if (!t) { toast('اختر قالباً أولاً', 'err'); return markInvalid($('dxSel')); }
      TPL.applyDx(t, V); saveExam(true); toast('طُبّق القالب: ' + t.name, 'ok');
    };
    $('dxSave').onclick = () => {
      const name = $('dxName').value.trim();
      if (!name) { toast('اكتب اسماً للقالب', 'err'); return markInvalid($('dxName')); }
      const g = id => $(id).value.trim();
      if (!g('ex_diagnosis') && !g('ex_complaint')) return toast('اكتب الشكوى أو التشخيص أولاً ليُحفظ في القالب', 'err');
      const fu = $('ex_followUp').value, days = fu ? Math.max(0, Math.round((new Date(fu) - new Date(V.date)) / 864e5)) : 0;
      const r = TPL.saveOwn('dx', name, { complaint: g('ex_complaint'), history: g('ex_history'), diagnosis: g('ex_diagnosis'), notes: g('ex_notes'), followDays: days });
      saveExam(true); drawExam(); toast(r && r.updated ? 'حُدّث القالب «' + name + '»' : 'حُفظ القالب «' + name + '»', 'ok');
    };
  }
  ['ex_allergies', 'ex_chronic'].forEach(id => $(id) && ($(id).onchange = () => { saveExam(true); drawSummary(); drawRx(); }));
}
async function saveExam(silent) {
  if (locked() || !$('ex_complaint')) return true;
  if (!NabdAPI || !NabdAPI.isServer() || !NabdAPI.session()) {
    const msg = NabdAPI && NabdAPI.visitErrorText ? NabdAPI.visitErrorText({ status: 0 }) : 'تعذّر الاتصال بالخادم';
    toast(msg, 'err');
    return false;
  }
  const vitals = {}; ['bp', 'pulse', 'temp', 'weight', 'spo2', 'height'].forEach(k => vitals[k] = $('vt_' + k).value.trim());
  const body = { vitals, complaint: $('ex_complaint').value.trim(), history: $('ex_history').value.trim(), diagnosis: $('ex_diagnosis').value.trim(),
    clinicalNotes: $('ex_notes').value.trim(), followUp: $('ex_followUp').value, version: V.version ?? 1 };
  try {
    const res = await NabdAPI.request('PATCH', '/api/visits/' + encodeURIComponent(VID), body);
    if (res.status === 409 && res.data && res.data.code === 'stale') {
      // Reload the server state instead of overwriting it with a stale version.
      const err = await loadVisitFromServer();
      if (!err && V) {
        drawAll();
        toast(NabdAPI.visitErrorText(res), 'warn');
      } else {
        toast(NabdAPI.visitErrorText(err || res), 'err');
      }
      return false;
    }
    if (res.status >= 200 && res.status < 300 && res.data) {
      V = withVisitDate(NabdAPI.mapVisit(res.data));
      NabdAPI.hydrateTable('visits');
      if (!silent) toast('تم حفظ الكشف', 'ok');
      return true;
    }
    toast(NabdAPI.visitErrorText(res), 'err');
    return false;
  } catch (e) {
    toast(NabdAPI.visitErrorText({ status: 0, data: null, error: e }), 'err');
    return false;
  }
}

/* ---------- 2) الوصفة ---------- */
const meds = () => DB.get('medicines').filter(m => m.active !== false);
const medLabel = m => `${m.name} ${m.strength} — ${m.form} (المتوفر ${m.qty})`;
const ddiBase = () => DB.get('rx').filter(r => String(r.visit) === String(VID) && r.status !== RX_ST.cancel).flatMap(r => r.items.map(i => ({ name: i.name, med: i.med, _new: false })));
const ddiNow = m => DDI.check(ddiBase().concat(rxDraft.map(l => ({ name: l.name, med: l.med, _new: true }))).concat(m ? [{ name: m.name, med: m.id, _new: true }] : []));
let ddiOK = '';                                  // تفاعلات شديدة تم تأكيد الإرسال رغم وجودها
let allergyOK = null;                            // دواء تم تأكيده رغم تنبيه الحساسية
function drawRx() {
  const sent = DB.get('rx').filter(r => String(r.visit) === String(VID));
  $('nRx').textContent = sent.length + rxDraft.length || '';
  const fv = favs(), sg = locked() ? { dx: '', list: [] } : rxSuggestions(); sugList = sg.list;
  const quick = locked() ? '' : `<div class="card qk-card"><h3>★ أدويتي المفضلة وجرعات جاهزة</h3>
    <div class="qk-row">${fv.length ? fv.map(f => `<span class="qk-chip"><button type="button" class="qk-add" data-fav="${f.id}" title="إضافة للمسودة بنقرة واحدة"><b>${esc(favLabel(f))}</b><small>${esc(doseText(f))}</small></button><button type="button" class="qk-x" data-favrm="${f.id}" title="إزالة من المفضلة" aria-label="إزالة">×</button></span>`).join('') : '<span class="muted">لا توجد أدوية مفضلة بعد — اضغط ☆ بجانب أي دواء في المسودة، أو «حفظ كمفضل» عند إضافته.</span>'}</div>
    <h4 class="sub-h">${sg.dx ? 'سبق أن وصفتَ لتشخيص «' + esc(sg.dx.length > 40 ? sg.dx.slice(0, 40) + '…' : sg.dx) + '»' : 'مقترح من تشخيصك السابق'}</h4>
    <div class="qk-row">${sg.list.length ? sg.list.map((x, i) => `<button type="button" class="qk-chip qk-add sug" data-sug="${i}"><b>+ ${esc(favLabel(x.it))}</b><small>${esc(doseText(x.it))} · ${x.n === 1 ? 'مرة واحدة' : x.n + ' مرات'}</small></button>`).join('') : `<span class="muted">${sg.dx ? 'لا توجد وصفات سابقة لنفس التشخيص.' : 'اكتب التشخيص في تبويب الكشف لتظهر الاقتراحات.'}</span>`}</div></div>`;
  const tplBar = locked() ? '' : `<div class="card tpl-bar"><h3>${icon('file-text')} قوالب الوصفات</h3><div class="tpl-row">
      <select class="form-control" id="rxTplSel"><option value="">-- اختر وصفة شائعة --</option>${TPL.list('rx').map(t => `<option value="${t.id}">${esc(t.name)} (${t.items.length})</option>`).join('')}</select>
      <button class="btn btn-primary" id="rxTplApply" type="button">${icon('check')} إضافة للمسودة</button>
      <span class="tpl-sep"></span>
      <input class="form-control" id="rxTplName" placeholder="اسم قالب من المسودة الحالية" maxlength="60">
      <button class="btn btn-gray" id="rxTplSave" type="button" ${rxDraft.length ? '' : 'disabled'}>${icon('plus')} حفظ كقالب</button></div>
      <div id="rxTplMsg"></div>${TPL.list('rx').length ? '' : '<div class="tpl-empty">لا توجد قوالب وصفات خاصة بك بعد. احفظ المسودة كقالب، أو انسخ من <a href="templates.html">مكتبة العيادة</a>.</div>'}<div class="tpl-hint">تُتخطّى الأدوية غير المتوفرة أو المنتهية أو المتعارضة مع حساسية المريض، وتُعرض أسماؤها للمراجعة.</div></div>`;
  const form = locked() ? '' : `<div class="card"><h3>إضافة دواء</h3>
      <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
        <div class="form-group" style="grid-column:span 2"><label>الدواء</label><select class="form-control" id="mSel"></select></div>
        <div class="form-group"><label>عدد الوحدات / جرعة</label><input class="form-control" id="mUnits" type="number" min="0.5" step="0.5" value="1"></div>
        <div class="form-group"><label>التكرار</label><select class="form-control" id="mFreq">${FREQS.map((f, i) => `<option value="${i}">${f[0]}</option>`).join('')}</select></div>
        <div class="form-group"><label>المدة (أيام)</label><input class="form-control" id="mDays" type="number" min="1" value="5"></div>
        <div class="form-group"><label>الكمية الإجمالية</label><input class="form-control" id="mQty" type="number" min="1" value="5"></div>
        <div class="form-group" style="grid-column:span 2"><label>تعليمات</label><input class="form-control" id="mNote" placeholder="بعد الأكل، مع كوب ماء..."></div>
        <div class="form-group"><label>&nbsp;</label><div class="actions" style="margin:0"><button class="btn btn-primary" id="mAdd" type="button">${icon('plus')} إضافة للوصفة</button><button class="btn btn-gray" id="mFav" type="button" title="احفظ الدواء بهذه الجرعة ليُضاف لاحقاً بنقرة واحدة">☆ حفظ كمفضل</button></div></div>
      </div><div id="mWarn"></div></div>`;
  const draft = `<div class="card table-wrap" style="padding:0"><div class="toolbar" style="padding:14px 14px 0"><h3 style="margin:0">مسودة الوصفة (لم تُرسل)</h3></div>
    <table class="grid"><thead><tr><th>الدواء</th><th>الجرعة</th><th>المدة</th><th>الكمية</th><th>تعليمات</th><th></th></tr></thead><tbody id="dRows">${rxDraft.length ? rxDraft.map((l, i) =>
      `<tr><td>${esc(l.name)} ${esc(l.strength)}</td><td>${l.units} × ${esc(l.freq)}</td><td>${l.days} يوم</td><td>${l.qty}</td><td>${esc(l.note)}</td>
       <td>${locked() ? '' : `<button class="btn btn-gray btn-sm" data-favline="${i}" title="حفظ كمفضل">${fv.some(f => favKey(f) === favKey(l)) ? '★' : '☆'}</button> <button class="btn btn-danger btn-sm" data-rm="${i}">حذف</button>`}</td></tr>`).join('') : emptyRow(6, 'pill', 'لا توجد أدوية في المسودة', '', '', '')}</tbody></table>
    ${!locked() && rxDraft.length ? `<div class="actions" style="padding:0 14px 14px"><button class="btn btn-success" id="rxSend" type="button">${icon('send')} إرسال الوصفة للصيدلية</button></div>` : ''}</div>`;
  const sentHtml = `<div class="card table-wrap" style="padding:0"><div class="toolbar" style="padding:14px 14px 0"><h3 style="margin:0">الوصفات المرسلة</h3></div>
    <table class="grid"><thead><tr><th>رقم</th><th>الأدوية</th><th>الوقت</th><th>الحالة</th><th></th></tr></thead><tbody>${sent.length ? sent.map(r =>
      `<tr><td>${r.id}</td><td>${esc(r.items.map(i => i.name + (r.status !== RX_ST.new && r.status !== RX_ST.cancel ? ' (' + i.dispensed + '/' + i.qty + ')' : ' × ' + i.qty)).join('، '))}</td><td>${esc(timeText(r.created))}</td>
       <td><span class="badge ${RX_BADGE[r.status]}">${esc(r.status)}</span>${isRxOpen(r) && !rxPayment(r).ok ? ` <span class="badge orange" title="${esc(rxPayment(r).text)}">${icon('lock', 12)} بانتظار السداد</span>` : ''}</td>
       <td><a class="btn btn-primary btn-sm" href="rxprint.html?id=${r.id}" title="طباعة">${icon('printer')}</a> ${r.status === RX_ST.new && !locked() ? `<button class="btn btn-warn btn-sm" data-cancel="${r.id}">إلغاء</button>` : ''}</td></tr>`).join('') : emptyRow(5, 'send', 'لم تُرسل وصفات بعد', '', '', '')}</tbody></table></div>`;
  $('tab-rx').innerHTML = quick + tplBar + form + (locked() ? '' : DDI.html(ddiNow(), icon('alert'))) + draft + sentHtml;
  hydrateIcons($('tab-rx'));
  if (locked()) return;

  $('rxTplApply').onclick = () => {
    const t = DB.find('rxtemplates', $('rxTplSel').value);
    if (!t) { toast('اختر قالب وصفة أولاً', 'err'); return markInvalid($('rxTplSel')); }
    const { lines, skipped } = TPL.rxLines(t, pat(), rxDraft);
    rxDraft = rxDraft.concat(lines); keep('rx', rxDraft); drawRx();
    if (skipped.length) $('rxTplMsg').innerHTML = `<div class="alert-box warn">${icon('alert')}<div><strong>تم تخطّي ${skipped.length}:</strong><br>${skipped.map(esc).join('<br>')}</div></div>`;
    toast(lines.length ? `أُضيف ${lines.length} دواء من «${t.name}»` : 'لم يُضَف أي دواء من القالب', lines.length ? 'ok' : 'err'); hydrateIcons($('tab-rx'));
  };
  $('rxTplSave').onclick = () => {
    const name = $('rxTplName').value.trim();
    if (!name) { toast('اكتب اسماً للقالب', 'err'); return markInvalid($('rxTplName')); }
    if (!rxDraft.length) return;
    const r = TPL.saveOwn('rx', name, { items: rxDraft.map(l => ({ name: l.name, strength: l.strength, units: l.units, freq: l.freq, days: l.days, note: l.note, qty: l.qty })) });
    drawRx(); toast(r && r.updated ? 'حُدّث القالب «' + name + '»' : 'حُفظ القالب «' + name + '»', 'ok');
  };
  const fillM = () => { $('mSel').innerHTML = '<option value="">-- اختر الدواء --</option>' + meds().map(m => `<option value="${m.id}">${esc(medLabel(m))}</option>`).join(''); };
  fillM(); combobox($('mSel'), { refill: fillM });
  const calc = () => { const t = FREQS[$('mFreq').value][1]; if (FREQS[$('mFreq').value][0] !== 'عند اللزوم') $('mQty').value = Math.ceil(Number($('mUnits').value || 0) * t * Number($('mDays').value || 0)) || 1; };
  ['mUnits', 'mFreq', 'mDays'].forEach(id => $(id).oninput = $(id).onchange = calc);
  const warn = () => {
    const m = DB.find('medicines', $('mSel').value); allergyOK = null; $('mAdd').innerHTML = icon('plus') + ' إضافة للوصفة';
    if (!m) return $('mWarn').innerHTML = '';
    const st = medStatus(m), hits = allergyHits(pat(), m); let h = '';
    if (hits.length) h += `<div class="alert-box danger">${icon('alert')}<div><strong>تنبيه حساسية!</strong> المريض لديه حساسية مسجّلة تتعارض مع «${esc(m.name)}» (${esc(hits.join('، '))}).</div></div>`;
    if (st.expired) h += `<div class="alert-box danger">${icon('alert')}<div>هذا الدواء منتهي الصلاحية في المخزون (${esc(m.expiry)}).</div></div>`;
    else if (st.out) h += `<div class="alert-box warn">${icon('info')}<div>الدواء غير متوفر حالياً في الصيدلية.</div></div>`;
    else if (st.low) h += `<div class="alert-box warn">${icon('info')}<div>مخزون هذا الدواء منخفض (${m.qty}).</div></div>`;
    h += DDI.html(ddiNow(m).filter(x => x.a === m.name || x.b === m.name), icon('alert'));
    $('mWarn').innerHTML = h;
    if (hits.length) $('mAdd').innerHTML = icon('alert') + ' إضافة رغم التحذير';
  };
  $('mSel').onchange = warn;
  $('mAdd').onclick = () => {
    const m = DB.find('medicines', $('mSel').value);
    if (!m) { toast('اختر الدواء', 'err'); return markInvalid($('mSel')); }
    if (medStatus(m).expired) return toast('لا يمكن وصف دواء منتهي الصلاحية', 'err');
    if (rxDraft.some(l => String(l.med) === String(m.id))) return toast('الدواء موجود في المسودة بالفعل', 'err');
    if (allergyHits(pat(), m).length && allergyOK !== m.id) { allergyOK = m.id; return toast('اضغط مرة أخرى لتأكيد الإضافة رغم الحساسية', 'err'); }
    if (!Number($('mQty').value) || Number($('mQty').value) < 1) { toast('أدخل الكمية', 'err'); return markInvalid($('mQty')); }
    rxDraft.push(formLine(m));
    keep('rx', rxDraft); drawRx(); toast('أُضيف إلى المسودة', 'ok');
  };
  const formLine = m => ({ med: m.id, name: m.name, strength: m.strength, form: m.form, price: Number(m.price), units: Number($('mUnits').value) || 1,
    freq: FREQS[$('mFreq').value][0], days: Number($('mDays').value), qty: Number($('mQty').value), note: $('mNote').value.trim(), dispensed: 0 });
  $('mFav').onclick = () => {
    const m = DB.find('medicines', $('mSel').value);
    if (!m) { toast('اختر الدواء أولاً', 'err'); return markInvalid($('mSel')); }
    const up = saveFav(formLine(m)); drawRx(); toast(up ? 'حُدّثت جرعة «' + m.name + '» في المفضلة' : 'أُضيف «' + m.name + '» إلى المفضلة', 'ok');
  };
  calc();
  if ($('rxSend')) $('rxSend').onclick = sendRx;
}
function sendRx() {
  if (!rxDraft.length) return;
  const hi = ddiNow().filter(x => x.sev === 'high'), sig = hi.map(x => x.a + '+' + x.b).join('|');
  if (hi.length && ddiOK !== sig) { ddiOK = sig; return toast('في الوصفة تفاعلات دوائية شديدة — راجعها ثم اضغط «إرسال» مرة أخرى للتأكيد', 'err'); }
  const r = DB.insert('rx', { visit: V.id, patient: V.patient, doctor: V.doctor, date: today(), created: nowIso(), status: RX_ST.new, items: rxDraft, dispensedBy: '', dispensedAt: null });
  syncInvoice(V.id);                               // تُضاف أدوية الوصفة للفاتورة ليحصّلها الاستقبال قبل الصرف
  const pay = rxPayment(r), pn = nameOf('patients', V.patient);
  if (pay.ok) {
    DB.update('rx', r.id, { payNotified: true });
    notify({ to: 'pharmacist', type: 'rx', text: `وصفة جديدة #${r.id} للمريض ${pn} (${nameOf('doctors', V.doctor)}) — مسدّدة وجاهزة للصرف`, link: 'rx.html' });
  } else {
    notify({ to: 'reception', type: 'invoice', text: `وصفة #${r.id} للمريض ${pn} بانتظار السداد${pay.rem ? ' — المتبقي ' + money(pay.rem) : ''}`, link: 'invoice.html' });
  }
  rxDraft = []; keep('rx', rxDraft); drawRx();
  toast(pay.ok ? 'أُرسلت الوصفة #' + r.id + ' إلى الصيدلية' : 'أُرسلت الوصفة #' + r.id + ' — تُصرف بعد سداد الفاتورة في الاستقبال', 'ok');
}
function addFromItems(items) {                    // إضافة بنقرة واحدة مع نفس فحوصات الأمان (حساسية، صلاحية، تكرار)
  const { lines, skipped } = TPL.rxLines({ items }, pat(), rxDraft);
  rxDraft = rxDraft.concat(lines); keep('rx', rxDraft); drawRx();
  if (skipped.length && $('rxTplMsg')) $('rxTplMsg').innerHTML = `<div class="alert-box warn">${icon('alert')}<div><strong>تم تخطّي ${skipped.length}:</strong><br>${skipped.map(esc).join('<br>')}</div></div>`;
  toast(lines.length ? 'أُضيف إلى المسودة: ' + lines.map(l => l.name).join('، ') : 'لم يُضَف الدواء', lines.length ? 'ok' : 'err'); hydrateIcons($('tab-rx'));
}
$('tab-rx').onclick = e => {
  const rm = e.target.closest('[data-rm]'), c = e.target.closest('[data-cancel]');
  const fa = e.target.closest('[data-fav]'), fr = e.target.closest('[data-favrm]'), fs = e.target.closest('[data-sug]'), fl = e.target.closest('[data-favline]');
  if (locked()) return;
  if (fa) { const f = favs().find(x => String(x.id) === fa.dataset.fav); if (f) addFromItems([f]); }
  if (fs && sugList[fs.dataset.sug]) addFromItems([sugList[fs.dataset.sug].it]);
  if (fr) { DB.remove('rxfavs', fr.dataset.favrm); drawRx(); toast('أُزيل من المفضلة', 'ok'); }
  if (fl && rxDraft[fl.dataset.favline]) { const up = saveFav(rxDraft[fl.dataset.favline]); drawRx(); toast(up ? 'حُدّثت الجرعة في المفضلة' : 'أُضيف إلى المفضلة', 'ok'); }
  if (rm) { rxDraft.splice(Number(rm.dataset.rm), 1); keep('rx', rxDraft); drawRx(); }
  if (c) { DB.update('rx', c.dataset.cancel, { status: RX_ST.cancel }); syncInvoice(VID); drawRx(); toast('أُلغيت الوصفة', 'ok'); }
};

/* ---------- 3) طلب الفحص ---------- */
let labQ = '';
function drawLab() {
  const reqs = DB.get('labreqs').filter(r => String(r.visit) === String(VID));
  $('nLab').textContent = reqs.length || '';
  const ordered = new Set(reqs.filter(r => r.status !== LAB_ST.cancel).flatMap(r => r.items.map(i => String(i.test))));
  const tests = DB.get('labtests').filter(t => t.active !== false && (!labQ || norm(t.name + ' ' + t.category).includes(norm(labQ))));
  const cats = [...new Set(tests.map(t => t.category))];
  const total = labSel.reduce((s, id) => s + Number((DB.find('labtests', id) || {}).price || 0), 0);
  const form = locked() ? '' : `<div class="card"><h3>اختيار الفحوصات</h3>
    <div class="toolbar"><input class="form-control search" id="lQ" placeholder="بحث في الفحوصات..." value="${esc(labQ)}"></div>
    ${cats.map(c => `<div class="lab-cat"><h4 class="sub-h">${esc(c)}</h4><div class="lab-grid">${tests.filter(t => t.category === c).map(t =>
      `<label class="lab-opt${labSel.includes(String(t.id)) ? ' on' : ''}${ordered.has(String(t.id)) ? ' off' : ''}"><input type="checkbox" data-t="${t.id}" ${labSel.includes(String(t.id)) ? 'checked' : ''} ${ordered.has(String(t.id)) ? 'disabled' : ''}>
       <span>${esc(t.name)}</span><small>${ordered.has(String(t.id)) ? 'مطلوب' : money(t.price)}</small></label>`).join('')}</div></div>`).join('') || '<div class="np-empty">لا فحوصات مطابقة</div>'}
    <div class="form-grid" style="margin-top:14px"><div class="form-group"><label>الأولوية</label><div class="radio-row"><label><input type="radio" name="prio" value="عادي" checked> عادي</label><label><input type="radio" name="prio" value="مستعجل"> مستعجل</label></div></div>
      <div class="form-group" style="grid-column:span 2"><label>معلومات سريرية للمختبر</label><input class="form-control" id="lNote" placeholder="سبب الطلب (لا يُرسل التشخيص الكامل)"></div></div>
    <div class="actions"><button class="btn btn-success" id="lSend" type="button" ${labSel.length ? '' : 'disabled'}>${icon('send')} إرسال للمختبر (${labSel.length} فحص — ${money(total)})</button></div></div>`;
  const list = `<div class="card"><h3>الطلبات المرسلة</h3>${reqs.length ? reqs.map(r => {
    if (r.status === LAB_ST.done && !r.seen && W) DB.update('labreqs', r.id, { seen: true });
    return `<div class="lab-req"><div class="lr-head"><strong>طلب #${r.id}</strong> <span class="badge ${LAB_BADGE[r.status]}">${esc(r.status)}</span>${r.priority === 'مستعجل' ? ' <span class="badge red">مستعجل</span>' : ''}
      <span class="muted">${esc(timeText(r.created))}</span>
      <span class="grow"></span>${r.status === LAB_ST.done ? `<a class="btn btn-primary btn-sm" href="labprint.html?id=${r.id}">${icon('printer')} طباعة</a>` : ''}
      ${r.status === LAB_ST.new && !locked() ? `<button class="btn btn-warn btn-sm" data-lcancel="${r.id}">إلغاء</button>` : ''}</div>
      ${r.status === LAB_ST.done ? `<div class="table-wrap"><table class="grid"><thead><tr><th>الفحص</th><th>النتيجة</th><th>الوحدة</th><th>المدى الطبيعي</th><th></th></tr></thead><tbody>${r.items.map(i =>
        `<tr><td>${esc(i.name)}</td><td><b>${esc(i.result)}</b></td><td>${esc(i.unit)}</td><td>${esc(rangeText(i))}</td><td>${flagHtml(i.flag)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="muted">${esc(r.items.map(i => i.name).join('، '))}</div>`}</div>`;
  }).join('') : '<div class="np-empty">لم تُرسل طلبات فحص بعد</div>'}</div>`;
  $('tab-lab').innerHTML = form + list;
  hydrateIcons($('tab-lab'));
  if (locked()) return;
  $('lQ').oninput = e => { labQ = e.target.value; const pos = e.target.selectionStart; drawLab(); $('lQ').focus(); $('lQ').setSelectionRange(pos, pos); };
  $('lSend').onclick = sendLab;
}
$('tab-lab').onchange = e => {
  const t = e.target.dataset && e.target.dataset.t; if (!t) return;
  labSel = e.target.checked ? [...new Set(labSel.concat(String(t)))] : labSel.filter(x => x !== String(t));
  keep('lab', labSel); drawLab();
};
$('tab-lab').onclick = e => {
  const c = e.target.closest('[data-lcancel]'); if (!c) return;
  DB.update('labreqs', c.dataset.lcancel, { status: LAB_ST.cancel }); syncInvoice(VID); drawLab(); toast('أُلغي طلب الفحص', 'ok');
};
function sendLab() {
  if (!labSel.length) return;
  const items = labSel.map(id => DB.find('labtests', id)).filter(Boolean).map(t => ({ test: t.id, name: t.name, unit: t.unit, low: t.low, high: t.high, kind: t.kind, price: Number(t.price), result: '', flag: '' }));
  const prio = document.querySelector('input[name="prio"]:checked').value;
  const r = DB.insert('labreqs', { visit: V.id, patient: V.patient, doctor: V.doctor, date: today(), created: nowIso(), status: LAB_ST.new, priority: prio, clinical: $('lNote').value.trim(), items, seen: false });
  notify({ to: 'lab', type: 'lab', text: `${prio === 'مستعجل' ? '⚠ مستعجل — ' : ''}طلب فحص جديد #${r.id} للمريض ${nameOf('patients', V.patient)} (${items.length} فحص)`, link: 'lab.html' });
  const added = items.reduce((a, i) => a + Number(i.price || 0), 0);
  askPayment(V.id, `الطبيب طلب ${items.length > 1 ? items.length + ' فحوصات' : 'فحص ' + items[0].name}`, added);   // يحدّث الفاتورة + ينبّه الاستقبال بالمبلغ
  labSel = []; keep('lab', labSel); drawLab(); toast('أُرسل الطلب #' + r.id + ' إلى المختبر', 'ok');
}

/* ---------- 4) الشهادات الطبية / تقارير الإجازة المرضية / التحويلات ----------
   تُطبع بنفس قالب الوصفة (docprint.html). المنطق المشترك في js/docs.js */
let docType = 'sick';
let docDraft = load('doc', {});                  // قيم الحقول غير المُصدرة (تبقى عند التنقل بين التبويبات)
const DOC_FIELDS = { sick: ['dFrom', 'dDays', 'dNote', 'dDx'], cert: ['cPurpose', 'cText', 'cDx'], referral: ['rSpec', 'rName', 'rUrg', 'rReason', 'rSummary'] };
const certStem = () => { const F = isFemale(pat()); return `راجع${F ? 'ت' : ''} ${F ? 'المذكورة' : 'المذكور'} أعلاه العيادة بتاريخ ${dayLong(V.date) || dayShort(today())} وجرى ${F ? 'فحصها' : 'فحصه'} سريرياً، وتبيّن أنّ `; };
function refSummaryDefault() {
  const rx = DB.get('rx').filter(r => String(r.visit) === String(VID) && r.status !== RX_ST.cancel).flatMap(r => r.items.map(i => i.name + (i.strength ? ' ' + i.strength : '')));
  const lab = DB.get('labreqs').filter(r => String(r.visit) === String(VID) && r.status !== LAB_ST.cancel).flatMap(r => r.items.map(i => i.name));
  return [V.complaint && 'الشكوى: ' + V.complaint, V.diagnosis && 'التشخيص: ' + V.diagnosis, rx.length && 'الأدوية الموصوفة: ' + rx.join('، '), lab.length && 'الفحوصات المطلوبة: ' + lab.join('، ')].filter(Boolean).join('\n');
}
function drawDocs() {
  const list = DB.get('docs').filter(x => String(x.visit) === String(VID)).sort((a, b) => String(b.created).localeCompare(String(a.created)));
  $('nDoc').textContent = list.filter(x => x.status !== DOC_ST.cancel).length || '';
  const dv = (k, d) => docDraft[k] != null ? docDraft[k] : d;
  const spec = DB.get('specialties').map(x => `<option value="${esc(x.name)}"></option>`).join('');
  const panel = (t, inner) => `<div data-dp="${t}" ${docType === t ? '' : 'hidden'}>${inner}</div>`;
  const form = locked()
    ? (W && V.status === VISIT_ST.done ? `<div class="alert-box warn">${icon('info')}<div>الكشف مكتمل. أعد فتح الكشف لإصدار مستند جديد، ويمكنك طباعة المستندات الصادرة أدناه.</div></div>` : '')
    : `<div class="card dc-form"><h3>إصدار مستند جديد</h3>
      <div class="seg" id="dTypes" style="margin-bottom:14px">${Object.keys(DOC_TYPES).map(t => `<button type="button" data-dt="${t}" class="${docType === t ? 'on' : ''}">${icon(DOC_TYPES[t].icon)} ${DOC_TYPES[t].label}</button>`).join('')}</div>
      ${panel('sick', `<div class="form-grid">
        <div class="form-group"><label>من تاريخ <span class="req">*</span></label><input class="form-control" id="dFrom" type="date" value="${esc(dv('dFrom', isDateKey(V.date) ? V.date : today()))}"></div>
        <div class="form-group"><label>عدد أيام الإجازة <span class="req">*</span></label><input class="form-control" id="dDays" type="number" min="1" max="${SICK_MAX_DAYS}" step="1" value="${esc(dv('dDays', '1'))}"></div>
        <div class="form-group full"><label>ملاحظات تظهر في التقرير (اختياري)</label><input class="form-control" id="dNote" maxlength="200" placeholder="مثال: راحة تامة في المنزل" value="${esc(dv('dNote', ''))}"></div>
        <div class="form-group full"><div class="radio-row"><label><input type="checkbox" id="dDx" ${dv('dDx', false) ? 'checked' : ''}> إظهار التشخيص في التقرير (بموافقة المريض)</label></div></div></div>
        <div class="dc-end" id="dEnd"></div>`)}
      ${panel('cert', `<div class="form-grid">
        <div class="form-group"><label>الغرض من الشهادة <span class="req">*</span></label><select class="form-control" id="cPurpose">${CERT_PURPOSES.map(x => `<option ${dv('cPurpose', 'عامة') === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="form-group full"><label>نص الشهادة <span class="req">*</span> <span class="muted">(أكمل الجملة بالاستنتاج الطبي)</span></label><textarea class="form-control" id="cText" rows="4">${esc(dv('cText', certStem()))}</textarea></div>
        <div class="form-group full"><div class="radio-row"><label><input type="checkbox" id="cDx" ${dv('cDx', false) ? 'checked' : ''}> إظهار التشخيص في الشهادة (بموافقة المريض)</label></div></div></div>`)}
      ${panel('referral', `<div class="form-grid">
        <div class="form-group"><label>التخصص / الجهة المحوَّل إليها <span class="req">*</span></label><input class="form-control" id="rSpec" list="spList" maxlength="80" placeholder="مثال: جراحة عظام، مستشفى..." value="${esc(dv('rSpec', ''))}"><datalist id="spList">${spec}</datalist></div>
        <div class="form-group"><label>اسم الطبيب / المنشأة (اختياري)</label><input class="form-control" id="rName" maxlength="80" value="${esc(dv('rName', ''))}"></div>
        <div class="form-group"><label>الأولوية</label><div class="radio-row">${REF_URGENCY.map(u => `<label><input type="radio" name="rUrg" value="${u}" ${dv('rUrg', 'عادي') === u ? 'checked' : ''}> ${u}</label>`).join('')}</div></div>
        <div class="form-group full"><label>سبب التحويل <span class="req">*</span></label><textarea class="form-control" id="rReason" rows="2">${esc(dv('rReason', ''))}</textarea></div>
        <div class="form-group full"><label>الملخص السريري (يُعبّأ من الكشف وتستطيع تعديله)</label><textarea class="form-control" id="rSummary" rows="5">${esc(dv('rSummary', refSummaryDefault()))}</textarea></div></div>`)}
      <div class="actions"><button class="btn btn-success" id="dIssue" type="button">${icon('check')} إصدار <span id="dIssueL">${DOC_TYPES[docType].label}</span></button></div></div>`;
  const rows = list.length ? list.map(x => {
    const T = DOC_TYPES[x.type] || { label: x.type, badge: 'blue' }, off = x.status === DOC_ST.cancel;
    return `<tr${off ? ' style="opacity:.6"' : ''}><td>${x.id}</td><td><span class="badge ${T.badge}">${esc(T.label)}</span></td><td>${esc(docSummary(x))}</td><td>${esc(timeText(x.created))}</td>
      <td><span class="badge ${DOC_BADGE[x.status] || 'blue'}">${esc(x.status)}</span></td>
      <td>${!off && can('doc.print') ? `<a class="btn btn-primary btn-sm" href="docprint.html?id=${x.id}" title="طباعة">${icon('printer')}</a>` : ''} ${!off && !locked() ? `<button class="btn btn-warn btn-sm" data-dcancel="${x.id}" type="button">إلغاء</button>` : ''}</td></tr>`;
  }).join('') : emptyRow(6, 'file-text', 'لم تُصدر شهادات أو تقارير أو تحويلات بعد', '', '', '');
  $('tab-doc').innerHTML = form + `<div class="card table-wrap" style="padding:0"><div class="toolbar" style="padding:14px 14px 0"><h3 style="margin:0">المستندات الصادرة لهذه الزيارة</h3></div>
    <table class="grid"><thead><tr><th>رقم</th><th>النوع</th><th>التفاصيل</th><th>الوقت</th><th>الحالة</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  hydrateIcons($('tab-doc'));
  if (!locked()) updateSickEnd();
}
function updateSickEnd() {
  const el = $('dEnd'); if (!el) return;
  const f = $('dFrom').value, n = Number($('dDays').value);
  el.textContent = isDateKey(f) && Number.isInteger(n) && n >= 1 ? `تنتهي الإجازة: ${dayLong(sickEnd(f, n))} — يستأنف الدوام: ${dayLong(addDaysKey(sickEnd(f, n), 1))}` : '';
}
function issueDoc(type) {
  if (locked()) return;
  const g = id => $(id) ? $(id).value : '';
  const f = type === 'sick' ? { from: g('dFrom'), days: g('dDays'), note: g('dNote') }
    : type === 'cert' ? { purpose: g('cPurpose'), text: g('cText'), stem: certStem().trim() }
    : { toSpec: g('rSpec'), toName: g('rName'), urgency: (document.querySelector('input[name="rUrg"]:checked') || {}).value, reason: g('rReason'), summary: g('rSummary') };
  const r = docValidate(type, f, V);
  if (!r.ok) { toast(r.msg, 'err'); if ($(r.field)) markInvalid($(r.field)); return; }
  saveExam(true);
  const dxBox = type === 'sick' ? $('dDx') : type === 'cert' ? $('cDx') : null;
  const dx = dxBox && dxBox.checked ? String(V.diagnosis || '').trim() : '';
  if (dxBox && dxBox.checked && !dx) { toast('لا يوجد تشخيص مسجّل في الكشف ليُدرج في المستند', 'err'); return markInvalid(dxBox); }
  const rec = DB.insert('docs', Object.assign({ type, visit: V.id, patient: V.patient, doctor: V.doctor, date: today(), created: nowIso(), status: DOC_ST.ok }, r.data, type === 'referral' ? {} : { dx }));
  DOC_FIELDS[type].forEach(k => delete docDraft[k]); keep('doc', docDraft);
  drawDocs(); toast('صدر ' + DOC_TYPES[type].label + ' رقم ' + rec.id + ' — يمكنك طباعته من الجدول', 'ok');
}
$('tab-doc').onclick = e => {
  const t = e.target.closest('[data-dt]'), c = e.target.closest('[data-dcancel]');
  if (t) {
    docType = t.dataset.dt;
    document.querySelectorAll('#dTypes button').forEach(b => b.classList.toggle('on', b === t));
    document.querySelectorAll('#tab-doc [data-dp]').forEach(x => x.hidden = x.dataset.dp !== docType);
    $('dIssueL').textContent = DOC_TYPES[docType].label;
  }
  if (c && !locked()) { DB.update('docs', c.dataset.dcancel, { status: DOC_ST.cancel, cancelledAt: nowIso() }); drawDocs(); toast('أُلغي المستند', 'ok'); }
  if (e.target.closest('#dIssue')) issueDoc(docType);
};
$('tab-doc').oninput = $('tab-doc').onchange = e => {                // حفظ مسودة الحقول + تحديث تاريخ نهاية الإجازة
  const el = e.target; if (!el || locked()) return;
  const k = el.name === 'rUrg' ? 'rUrg' : el.id;
  if (k && Object.values(DOC_FIELDS).some(a => a.includes(k))) { docDraft[k] = el.type === 'checkbox' ? el.checked : el.value; keep('doc', docDraft); }
  if (k === 'dFrom' || k === 'dDays') updateSickEnd();
};

/* ---------- 5) السجل ---------- */
function drawHist() {
  const past = DB.get('labreqs').filter(r => String(r.patient) === String(V.patient) && String(r.visit) !== String(VID) && r.status === LAB_ST.done && (OWN == null || String(r.doctor) === OWN)).reverse();
  $('tab-hist').innerHTML = `<div class="card">${patientFile(V.patient)}</div>
    <div class="card"><h3>فحوصات سابقة</h3>${past.length ? `<div class="table-wrap"><table class="grid"><thead><tr><th>طلب</th><th>التاريخ</th><th>الفحوصات</th><th></th></tr></thead><tbody>${past.map(r =>
      `<tr><td>${r.id}</td><td>${esc(r.date)}</td><td>${esc(r.items.map(i => i.name + ': ' + i.result + (i.flag && i.flag !== 'N' ? ' (' + FLAG_TXT[i.flag] + ')' : '')).join('، '))}</td><td><a class="btn btn-primary btn-sm" href="labprint.html?id=${r.id}">${icon('printer')}</a></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="np-empty">لا توجد فحوصات سابقة</div>'}</div>`;
  hydrateIcons($('tab-hist'));
}

/* ---------- إنهاء الكشف ---------- */
async function finishVisit() {
  if (!W || !V) return;
  if (!NabdAPI || !NabdAPI.isServer() || !NabdAPI.session()) {
    const msg = NabdAPI && NabdAPI.visitErrorText ? NabdAPI.visitErrorText({ status: 0 }) : 'تعذّر الاتصال بالخادم';
    toast(msg, 'err');
    return;
  }
  const saved = await saveExam(true);
  if (!saved) return;
  if (!V.diagnosis) { showTab('exam'); $('exMsg').className = 'msg err'; $('exMsg').textContent = 'أدخل التشخيص قبل إنهاء الكشف'; return markInvalid($('ex_diagnosis')); }
  if (rxDraft.length) { showTab('rx'); return toast('لديك أدوية في المسودة لم تُرسل بعد', 'err'); }
  if (labSel.length) { showTab('lab'); return toast('لديك فحوصات محدّدة لم تُرسل بعد', 'err'); }
  try {
    const res = await NabdAPI.request('POST', '/api/visits/' + encodeURIComponent(VID) + '/finish');
    if (res.status === 409 && res.data && res.data.code === 'stale') {
      const err = await loadVisitFromServer();
      if (!err && V) { drawAll(); toast(NabdAPI.visitErrorText(res), 'warn'); }
      else toast(NabdAPI.visitErrorText(err || res), 'err');
      return;
    }
    if (res.status >= 200 && res.status < 300 && res.data) {
      V = withVisitDate(NabdAPI.mapVisit(res.data));
      NabdAPI.hydrateTable('visits');
      const inv = syncInvoice(VID);
      notify({ to: 'reception', type: 'invoice', text: `انتهى كشف ${nameOf('patients', V.patient)} — فاتورة #${inv ? inv.id : ''} جاهزة للمراجعة والتحصيل`, link: 'invoice.html' });
      if (V.followUp && V.followNotified !== V.followUp) {
        V.followNotified = V.followUp;
        DB.update('visits', VID, { followNotified: V.followUp });
        notify({ to: 'reception', type: 'appt', text: `مطلوب حجز متابعة: ${nameOf('patients', V.patient)} مع ${nameOf('doctors', V.doctor)} بتاريخ ${V.followUp}`, link: 'appointments.html#followup' });
      }
      drawAll();
      toast('تم إنهاء الكشف وإنشاء الفاتورة تلقائياً', 'ok');
    } else {
      toast(NabdAPI.visitErrorText(res), 'err');
    }
  } catch (e) {
    toast(NabdAPI.visitErrorText({ status: 0, data: null, error: e }), 'err');
  }
}

async function reopenVisit() {
  if (!W || !V || V.status !== VISIT_ST.done) return;
  if (!NabdAPI || !NabdAPI.isServer() || !NabdAPI.session()) {
    const msg = NabdAPI && NabdAPI.visitErrorText ? NabdAPI.visitErrorText({ status: 0 }) : 'تعذّر الاتصال بالخادم';
    toast(msg, 'err');
    return;
  }
  try {
    const res = await NabdAPI.request('POST', '/api/visits/' + encodeURIComponent(VID) + '/reopen');
    if (res.status === 409 && res.data && res.data.code === 'stale') {
      const err = await loadVisitFromServer();
      if (!err && V) { drawAll(); toast(NabdAPI.visitErrorText(res), 'warn'); }
      else toast(NabdAPI.visitErrorText(err || res), 'err');
      return;
    }
    if (res.status >= 200 && res.status < 300 && res.data) {
      V = withVisitDate(NabdAPI.mapVisit(res.data));
      NabdAPI.hydrateTable('visits');
      drawAll();
      toast('أُعيد فتح الكشف', 'ok');
    } else {
      toast(NabdAPI.visitErrorText(res), 'err');
    }
  } catch (e) {
    toast(NabdAPI.visitErrorText({ status: 0, data: null, error: e }), 'err');
  }
}

function drawAll() { if (!V) return; drawHead(); drawSummary(); drawExam(); drawRx(); drawLab(); drawDocs(); drawHist(); }
initVisit();
setInterval(() => { const el = $('vTimer'); if (el && V && V.status !== VISIT_ST.done) el.textContent = fmtClock(visitSecs(V)); }, 1000);
addEventListener('storage', () => { if (!V) return; if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; drawHead(); drawSummary(); drawRx(); drawLab(); drawDocs(); });
