/* ==========================================================
   ux.js — تحسينات الواجهة (تُحمَّل بعد app.js وتعمل بعد اكتمال الصفحة)
   1 أيقونة الموقع  2 بحث سريع Ctrl+K  3 اختصارات لوحة المفاتيح
   4 تنبيه التغييرات غير المحفوظة  5 الجوال: بطاقات + شريط سفلي
   6 رسم بياني للرئيسية  7 إمكانية الوصول للنوافذ (ARIA + حبس التركيز)
   ========================================================== */
(function () {
  const L = s => (window.t ? t(s) : s);

  /* 1) أيقونة الموقع (SVG مضمّن) */
  if (!document.querySelector('link[rel~=icon]')) {
    const l = document.createElement('link'); l.rel = 'icon';
    l.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#2c6fbb"/><path d="M10 34h12l5-12 8 22 6-14h13" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    document.head.appendChild(l);
  }

  addEventListener('load', () => {
    if (!document.getElementById('sidebar')) return;       // صفحات بلا قائمة (الدخول)
    const content = document.getElementById('content');

    /* ---------- 2) البحث الشامل (زر في الشريط العلوي + Ctrl+K) ----------
       يبحث في كل ما يحق للمستخدم رؤيته (حسب صلاحيات الدور) ويُبنى الفهرس عند كل فتح فتظهر آخر البيانات. */
    const pageIc = a => a.querySelector('svg') ? a.querySelector('svg').outerHTML : '';
    const pages = [...document.querySelectorAll('#sidebar a')].map(a => ({ g: 'الصفحات', label: a.textContent.trim(), href: a.getAttribute('href'), ic: pageIc(a) }));
    const pn = id => nameOf('patients', id) || '';
    const own = ownDoctor();
    const GROUPS = { 'الصفحات': 'list', 'المرضى': 'users', 'المواعيد': 'calendar', 'الفواتير': 'receipt', 'الوصفات': 'pill', 'الشهادات والتقارير': 'file-text', 'طلبات المختبر': 'flask', 'الأطباء': 'stethoscope', 'الأدوية': 'package', 'فحوصات المختبر': 'list', 'اللوازم': 'box', 'الموردون': 'truck', 'المشتريات': 'cart', 'الخدمات': 'wrench', 'المستخدمين': 'user' };
    const find = (page, name) => page + '#find=' + encodeURIComponent(name);
    function buildIndex() {
      const out = [], add = (g, label, sub, href, extra) => out.push({ g, label: String(label || ''), sub: sub || '', href, k: norm([label, sub, extra].filter(Boolean).join(' ')) });
      const ok = p => can(PAGE_PERM[p]);
      try {
        if (ok('patients.html')) scopedPatients().forEach(p => add('المرضى', p.name, [p.mobile, p.tel].filter(Boolean)[0], find('patients.html', p.name), [p.mobile, p.tel, '#' + p.id].join(' ')));
        if (ok('appointments.html')) scopedAppointments().forEach(a => add('المواعيد', pn(a.patient), [a.date, a.time, nameOf('doctors', a.doctor)].filter(Boolean).join(' · '), 'appointments.html', a.status));
        if (ok('invoice.html')) DB.get('invoices').forEach(i => add('الفواتير', 'فاتورة #' + i.id + ' — ' + pn(i.patient), money(i.net) + ' · ' + (i.situation || ''), 'report.html?id=' + i.id, i.date));
        if (can('rx.print')) DB.get('rx').filter(r => own == null || String(r.doctor) === own).forEach(r => add('الوصفات', 'وصفة #' + r.id + ' — ' + pn(r.patient), r.date, 'rxprint.html?id=' + r.id, (r.items || []).map(x => x.name || x.medName || '').join(' ')));
        if (can('doc.print')) DB.get('docs').filter(x => x.status !== 'ملغى' && (own == null || String(x.doctor) === own)).forEach(x => add('الشهادات والتقارير', ({ sick: 'إجازة مرضية', cert: 'شهادة طبية', referral: 'تحويل طبي' }[x.type] || 'مستند') + ' #' + x.id + ' — ' + pn(x.patient), x.date, 'docprint.html?id=' + x.id, [x.purpose, x.toSpec, x.reason].filter(Boolean).join(' ')));
        if (can('lab.print')) DB.get('labreqs').filter(r => own == null || String(r.doctor) === own).forEach(r => add('طلبات المختبر', 'طلب #' + r.id + ' — ' + pn(r.patient), r.date, 'labprint.html?id=' + r.id, (r.items || []).map(x => x.name || '').join(' ')));
        if (ok('doctors.html')) DB.get('doctors').forEach(d => add('الأطباء', d.name, nameOf('specialties', d.specialty), find('doctors.html', d.name)));
        if (ok('medicines.html')) DB.get('medicines').forEach(m => add('الأدوية', m.name, [m.form, m.strength].filter(Boolean).join(' '), find('medicines.html', m.name)));
        if (ok('labtests.html')) DB.get('labtests').forEach(t => add('فحوصات المختبر', t.name, t.category, find('labtests.html', t.name)));
        if (ok('supplies.html')) {
          DB.get('supplies').forEach(x => add('اللوازم', x.name, x.category, find('supplies.html', x.name)));
          DB.get('suppliers').forEach(x => add('الموردون', x.name, x.phone, find('suppliers.html', x.name)));
          DB.get('purchases').forEach(x => add('المشتريات', 'طلب شراء #' + x.id + ' — ' + nameOf('suppliers', x.supplier), x.date + ' · ' + money(x.total), 'purchaseprint.html?id=' + x.id, [x.invoiceNo].concat((x.lines || []).map(l => l.name)).join(' ')));
        }
        if (ok('services.html')) DB.get('services').forEach(x => add('الخدمات', x.name, money(x.price), find('services.html', x.name)));
        if (ok('users.html')) DB.get('users').forEach(u => add('المستخدمين', u.fullName || u.name, u.name, find('users.html', u.name)));
      } catch (e) { }
      return out;
    }
    const pal = document.createElement('div'); pal.className = 'pal'; pal.hidden = true;
    pal.innerHTML = '<div class="pal-box" role="dialog" aria-modal="true" aria-label="بحث في الموقع"><div class="pal-top"><span class="pal-sic">' + icon('search') + '</span><input class="pal-in" placeholder="ابحث في كل الموقع: مريض، فاتورة، دواء، مورّد، صفحة..." aria-label="بحث في الموقع" autocomplete="off"><button class="pal-x" type="button" aria-label="إغلاق">' + icon('x', 16) + '</button></div><ul class="pal-list" role="listbox"></ul><div class="pal-foot">↑↓ Enter · Esc</div></div>';
    document.body.appendChild(pal);
    const inp = pal.querySelector('.pal-in'), list = pal.querySelector('.pal-list'); let sel = 0, cur = [], idx = [];
    const draw = () => {
      const q = norm(inp.value.trim());
      const per = q ? 6 : 0;
      const src = q ? idx.filter(x => x.k.includes(q)) : pages;
      const counts = {}; cur = [];
      src.forEach(x => { counts[x.g] = (counts[x.g] || 0) + 1; if (!q || counts[x.g] <= per) cur.push(x); });
      cur = cur.slice(0, 40); sel = Math.min(sel, Math.max(cur.length - 1, 0));
      let html = '', last = '';
      cur.forEach((x, i) => {
        if (x.g !== last) { last = x.g; html += '<li class="pal-grp" role="presentation">' + esc(L(x.g)) + (q && counts[x.g] > per ? ' <small>' + counts[x.g] + '</small>' : '') + '</li>'; }
        html += '<li role="option" data-i="' + i + '" class="' + (i === sel ? 'on' : '') + '"><span class="pal-ic">' + (x.ic || icon(GROUPS[x.g] || 'search')) + '</span><span class="pal-t">' + esc(x.label) + '</span>' + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</li>';
      });
      list.innerHTML = html || '<li class="pal-empty">' + esc(L('لا نتائج مطابقة')) + '</li>';
    };
    const openPal = () => { idx = buildIndex(); pal.hidden = false; inp.value = ''; sel = 0; draw(); inp.focus(); };
    const closePal = () => { pal.hidden = true; };
    const applyFind = v => { const s = content.querySelector('.search'); if (s) { s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); s.focus(); } };
    const go = i => {
      const x = cur[i]; if (!x) return;
      const m = x.href.match(/^([^#?]+)#find=(.+)$/);
      if (m && location.pathname.endsWith('/' + m[1]) && content.querySelector('.search')) { closePal(); applyFind(decodeURIComponent(m[2])); return; }   // الصفحة الحالية: فلترة فورية
      location.href = x.href;
    };
    inp.oninput = () => { sel = 0; draw(); };
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, cur.length - 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') go(sel);
      else if (e.key === 'Escape') closePal();
      const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    };
    list.onclick = e => { const li = e.target.closest('li[data-i]'); if (li) go(+li.dataset.i); };
    pal.onclick = e => { if (e.target === pal || e.target.closest('.pal-x')) closePal(); };
    const sb = document.createElement('button'); sb.className = 'search-pill'; sb.id = 'palBtn'; sb.type = 'button'; sb.title = 'Ctrl+K'; sb.setAttribute('aria-label', 'بحث في الموقع');
    sb.innerHTML = icon('search') + '<span class="sp-t">' + esc(L('بحث في الموقع')) + '</span><kbd>Ctrl K</kbd>';
    sb.onclick = openPal; const u = document.querySelector('.topbar .user'); if (u) u.insertBefore(sb, u.firstChild);

    /* ---------- 3) اختصارات لوحة المفاتيح ---------- */
    const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.hidden ? openPal() : closePal(); return; }
      if (!pal.hidden) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        const scope = document.querySelector('.modal.open') || content;
        const b = [...scope.querySelectorAll('.btn-success,.btn-primary[type=submit]')].find(x => x.offsetParent);
        if (b) { e.preventDefault(); b.click(); } return;
      }
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/') { const s = content.querySelector('.search,input[type=search]'); if (s) { e.preventDefault(); s.focus(); } }
      else if (e.key.toLowerCase() === 'n') {
        const b = [...content.querySelectorAll('.btn')].find(x => x.offsetParent && /جديد|حجز|New|Book/.test(x.textContent)); if (b) { e.preventDefault(); b.click(); const f = content.querySelector('.form-control:not([readonly])'); f && f.focus(); }
      }
    });

    /* الوصول من نتيجة بحث مريض: تعبئة خانة البحث */
    const m = location.hash.match(/^#find=(.+)/);
    if (m) { const s = content.querySelector('.search'); if (s) { s.value = decodeURIComponent(m[1]); s.dispatchEvent(new Event('input', { bubbles: true })); } history.replaceState(null, '', location.pathname); }

    /* ---------- 4) تنبيه التغييرات غير المحفوظة ---------- */
    let dirty = false;
    content.addEventListener('input', e => { if (!e.target.closest('.search,.toolbar,.pager,.combo-list,.pal') && !e.target.classList.contains('search')) dirty = true; });
    content.addEventListener('click', e => { if (e.target.closest('.btn-success,.btn-gray,[data-close],.modal-x')) setTimeout(() => dirty = false, 0); });
    new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes].some(n => n.classList && n.classList.contains('toast-i') && !n.classList.contains('err')))) dirty = false; }).observe(document.body, { subtree: true, childList: true });
    addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
    document.getElementById('logoutBtn')?.addEventListener('click', () => dirty = false);

    /* ---------- 5) الجوال: عناوين الخلايا + شريط سفلي ---------- */
    const label = () => document.querySelectorAll('table.grid').forEach(t => {
      const hs = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
      t.querySelectorAll('tbody tr').forEach(r => { if (r.dataset.lb) return; r.dataset.lb = 1; [...r.children].forEach((td, i) => { if (!td.classList.contains('empty') && hs[i]) td.setAttribute('data-label', hs[i]); }); });
    });
    label(); new MutationObserver(label).observe(content, { childList: true, subtree: true });

    const links = [...document.querySelectorAll('#sidebar a')];
    if (links.length) {
      const nav = document.createElement('nav'); nav.className = 'bnav'; nav.setAttribute('aria-label', 'التنقل السريع');
      nav.innerHTML = links.slice(0, 4).map(a => `<a href="${a.getAttribute('href')}" class="${a.classList.contains('active') ? 'on' : ''}">${a.querySelector('svg') ? a.querySelector('svg').outerHTML : ''}<span>${esc(a.textContent.trim())}</span></a>`).join('') + `<button type="button" id="bnMore">${icon('menu')}<span>${esc(L('المزيد'))}</span></button>`;
      document.body.appendChild(nav);
      document.getElementById('bnMore').onclick = () => document.getElementById('menuToggle').click();
    }

    /* ---------- 6) رسم بياني للرئيسية (آخر 7 أيام) ---------- */
    const stats = document.getElementById('stats');
    if (/dashboard\.html$/.test(location.pathname) && stats) {
      try {
        const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
        const isRec = me() && me().role === 'reception';   // الاستقبال: لا رسم إيرادات (ازدحام الأسبوع يغطي المواعيد)
        const showAp = !isRec && (can(PAGE_PERM['appointments.html']) || can(PAGE_PERM['myday.html'])), showRev = can(PAGE_PERM['reports.html']);
        if (showAp || showRev) {
          const ap = scopedAppointments().filter(a => a.status !== 'ملغي'), inv = DB.get('invoices').filter(i => i.situation !== 'ملغية');
          const series = showRev ? { name: 'الإيرادات', v: days.map(d => inv.filter(i => (i.dateKey || i.date) === d).reduce((s, i) => s + Number(i.net || 0), 0)) } : { name: 'المواعيد', v: days.map(d => ap.filter(a => a.date === d).length) };
          const max = Math.max(1, ...series.v), W = 560, H = 150, bw = 44, gap = (W - bw * 7) / 6;
          const fmt = new Intl.DateTimeFormat(window.LANG === 'en' ? 'en-US' : 'ar-EG-u-nu-latn', { weekday: 'short' });
          const bars = series.v.map((v, i) => { const h = Math.max(v ? 6 : 2, Math.round(v / max * (H - 34))), x = i * (bw + gap), last = i === 6;
            return `<g class="ch-b${last ? ' now' : ''}"><title>${v}</title><rect x="${x}" y="${H - 22 - h}" width="${bw}" height="${h}" rx="8"/><text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${fmt.format(new Date(days[i] + 'T12:00'))}</text>${v ? `<text class="v" x="${x + bw / 2}" y="${H - 28 - h}" text-anchor="middle">${money(v)}</text>` : ''}</g>`; }).join('');
          const card = document.createElement('div'); card.className = 'card'; card.id = 'chartCard'; const empty = series.v.every(v => !v);
          card.innerHTML = `<h3>${esc(L(series.name))} — ${esc(L('آخر 7 أيام'))}</h3>` + (empty
            ? `<div class="chart-empty"><span class="ce-ic">${icon(showRev ? 'banknote' : 'calendar', 22)}</span><b>${esc(L(showRev ? 'لا إيرادات خلال آخر 7 أيام' : 'لا مواعيد خلال آخر 7 أيام'))}</b><small>${esc(L('سيظهر الرسم هنا عند تسجيل أول حركة'))}</small></div>`
            : `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L(series.name))}">${bars}</svg>`);
          stats.after(card);
        }
      } catch (e) { }
    }

    /* ---------- 7) النوافذ: ARIA + حبس التركيز ---------- */
    let opener = null;
    document.querySelectorAll('.modal').forEach(md => {
      md.setAttribute('role', 'dialog'); md.setAttribute('aria-modal', 'true');
      const h = md.querySelector('h3,h2'); if (h) { h.id = h.id || 'mh' + Math.random().toString(36).slice(2, 7); md.setAttribute('aria-labelledby', h.id); }
      new MutationObserver(() => {
        if (md.classList.contains('open')) { opener = document.activeElement; setTimeout(() => (md.querySelector('.form-control:not([readonly]),button') || md).focus(), 60); }
        else if (opener && opener.focus) { opener.focus(); opener = null; }
      }).observe(md, { attributes: true, attributeFilter: ['class'] });
      md.addEventListener('keydown', e => {
        if (e.key !== 'Tab') return;
        const f = [...md.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select,textarea,[tabindex="0"]')].filter(x => x.offsetParent);
        if (!f.length) return; const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      });
    });
  });
})();
