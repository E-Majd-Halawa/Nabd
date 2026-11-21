'use strict';
/* ==========================================================
   queue.js — شاشة عرض الطابور (للاستقبال: شاشة/تلفاز)
   لكل طبيب: «الحالي» = كشف جارٍ، «التالي» = أول مريض حضر وينتظر.
   رقم الدور = ترتيب حجز الموعد في ذلك اليوم لذلك الطبيب (ثابت، لا يتغير بالإلغاء).
   التحديث تلقائي: حدث storage (نوافذ أخرى بالمتصفح نفسه) + استعلام دوري.
   ?doctor=ID يعرض طبيباً واحداً (شاشة لكل عيادة).
   ========================================================== */
if (!me()) halt('login.html');
if (!can('queue')) halt('denied.html?from=queue.html');

const POLL_MS = 3000;
const ONLY = new URLSearchParams(location.search).get('doctor');
const LS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const LSset = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let showNames = LS('clinic_queue_names', '1') === '1';
let sound = false;                       // يحتاج نقرة من المستخدم أولاً (سياسة المتصفح)
let lastHtml = '', lastCur = null;       // lastCur: null = أول عرض (بلا نغمة)

$('qLogo').innerHTML = brandLogo(26); $('qName').textContent = brandName($('qName').textContent);
$('qBack').innerHTML = icon('chevron-right', 18) + '<span>' + t('الرجوع') + '</span>';
$('qBack').href = homeFor(me().role);

/* ---------- الاسم: الاسم الأول فقط (خصوصية الشاشة العامة) ---------- */
const firstName = id => String(nameOf('patients', id) || '').trim().split(/\s+/)[0] || '';
const pad = n => String(n).padStart(2, '0');

/* ---------- حساب الحالة ---------- */
function snapshot() {
  const day = today();
  const visits = DB.get('visits');
  const all = DB.get('appointments').filter(a => a.date === day);
  const docs = DB.get('doctors').filter(d => d.active !== false && (!ONLY || String(d.id) === String(ONLY)));
  return docs.map(d => {
    const mine = all.filter(a => String(a.doctor) === String(d.id)).sort((a, b) => Number(a.id) - Number(b.id));
    if (!mine.length) return null;
    const ticket = new Map(mine.map((a, i) => [String(a.id), i + 1]));
    const live = mine.filter(a => !apptInactive(a.status));
    const vOf = a => visits.find(v => String(v.appt) === String(a.id));
    const byTime = (x, y) => x.time.localeCompare(y.time) || Number(x.id) - Number(y.id);
    const cur = live.filter(a => { const v = vOf(a); return v && v.status === VISIT_ST.run; })
      .sort((x, y) => String(vOf(x).started || '').localeCompare(String(vOf(y).started || '')))[0] || null;
    const waiting = live.filter(a => !vOf(a) && a.status === 'تم الحضور').sort(byTime);
    const away = live.filter(a => !vOf(a) && a.status !== 'تم الحضور').length;
    const done = live.filter(a => { const v = vOf(a); return v && v.status === VISIT_ST.done; }).length;
    const clinic = d.clinic ? nameOf('clinics', d.clinic) : '';
    const spec = d.specialty ? nameOf('specialties', d.specialty) : '';
    const item = a => ({ no: ticket.get(String(a.id)), name: firstName(a.patient), time: a.time });
    return { id: d.id, doctor: d.name, clinic, spec, cur: cur && item(cur), next: waiting[0] && item(waiting[0]),
      later: waiting.slice(1, 7).map(item), waitN: waiting.length, away, done };
  }).filter(Boolean).sort((a, b) => a.clinic.localeCompare(b.clinic, 'ar') || a.doctor.localeCompare(b.doctor, 'ar'));
}

/* ---------- العرض ---------- */
const who = x => showNames && x.name ? `<span class="qd-who">${esc(x.name)}</span>` : '';
const big = (x, cls) => x
  ? `<div class="qd-no ${cls}">${pad(x.no)}</div>${who(x)}`
  : `<div class="qd-no ${cls} none">—</div>`;

function cardHtml(c) {
  const later = c.later.length
    ? `<div class="qd-later"><span class="qd-lbl">${t('بانتظار الدور')}</span>${c.later.map(x => `<span class="qd-chip">${pad(x.no)}${showNames && x.name ? ' · ' + esc(x.name) : ''}</span>`).join('')}${c.waitN > c.later.length + 1 ? `<span class="qd-chip more">+${c.waitN - c.later.length - 1}</span>` : ''}</div>`
    : '';
  return `<section class="qd-card ${c.cur ? 'busy' : ''}" data-doc="${esc(c.id)}">
    <div class="qd-head"><div><h2>${esc(c.doctor)}</h2><p>${esc([c.clinic, c.spec].filter(Boolean).join(' · '))}</p></div>
      <div class="qd-counts"><span title="${t('في الانتظار')}">${icon('clock', 16)} ${c.waitN}</span></div></div>
    <div class="qd-split">
      <div class="qd-cell now"><div class="qd-lbl">${t('الحالي')}</div>${big(c.cur, 'cur')}</div>
      <div class="qd-cell nxt"><div class="qd-lbl">${t('التالي')}</div>${big(c.next, 'nxt')}</div>
    </div>${later}
    <div class="qd-foot2"><span>${t('لم يصل بعد')}: <b>${c.away}</b></span><span>${t('تم كشفهم')}: <b>${c.done}</b></span></div>
  </section>`;
}

function chime() {
  if (!sound) return;
  try {
    const ac = chime.ac || (chime.ac = new (window.AudioContext || window.webkitAudioContext)());
    [[880, 0], [1320, .18]].forEach(([f, d]) => {
      const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + d;
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.25, t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + .5);
      o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + .55);
    });
  } catch (e) {}
}

function render() {
  const data = snapshot();
  const html = data.length ? data.map(cardHtml).join('')
    : `<div class="qd-empty">${icon('calendar', 56)}<h2>${t('لا توجد مواعيد اليوم')}</h2></div>`;
  // إعادة بناء الـ DOM فقط عند تغيّر المحتوى (لا وميض ولا إعادة تشغيل للحركة)
  if (html !== lastHtml) {
    lastHtml = html;
    $('qGrid').innerHTML = html;
    // من تغيّر «الحالي» عنده: تأثير + نغمة (ليس في أول عرض)
    const cur = Object.fromEntries(data.map(c => [c.id, c.cur ? c.cur.no : 0]));
    if (lastCur) {
      let changed = false;
      data.forEach(c => { if (c.cur && lastCur[c.id] !== cur[c.id]) {
        changed = true;
        const el = $('qGrid').querySelector(`[data-doc="${c.id}"]`);
        if (el) { el.classList.add('pulse'); setTimeout(() => el.classList.remove('pulse'), 2400); }
      } });
      if (changed) chime();
    }
    lastCur = cur;
  }
  $('qGrid').dataset.n = data.length;
  const n = new Date();
  $('qUpd').textContent = t('آخر تحديث') + ' ' + n.toLocaleTimeString('en-GB');
  $('qDot').classList.add('ok');
}

/* ---------- الساعة والتاريخ ---------- */
function tick() {
  const n = new Date();
  $('qTime').textContent = n.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('qDate').textContent = n.toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (today() !== tick.day) { tick.day = today(); lastHtml = ''; lastCur = null; render(); }   // تبديل اليوم بعد منتصف الليل
}
tick.day = today();

/* ---------- الأزرار ---------- */
function paintTools() {
  $('qSound').innerHTML = icon('bell', 18) + '<span>' + t(sound ? 'كتم الصوت' : 'تفعيل الصوت') + '</span>';
  $('qSound').setAttribute('aria-pressed', sound);
  $('qNames').innerHTML = icon(showNames ? 'eye-off' : 'eye', 18) + '<span>' + t(showNames ? 'إخفاء الأسماء' : 'إظهار الأسماء') + '</span>';
  $('qNames').setAttribute('aria-pressed', showNames);
  $('qFull').innerHTML = icon('list', 18) + '<span>' + t('ملء الشاشة') + '</span>';
}
$('qSound').onclick = () => { sound = !sound; if (sound) chime(); paintTools(); };
$('qNames').onclick = () => { showNames = !showNames; LSset('clinic_queue_names', showNames ? '1' : '0'); lastHtml = ''; render(); paintTools(); };
$('qFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
$('themeBtn').onclick = () => applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') $('qFull').click(); });

applyTheme(getTheme());
paintTools();
hydrateIcons();
tick(); render();
setInterval(tick, 1000);
setInterval(render, POLL_MS);
addEventListener('storage', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
