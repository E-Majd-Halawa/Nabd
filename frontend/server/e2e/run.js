'use strict';
/* اختبار شامل بمتصفح حقيقي (Chromium): جهازان منفصلان (سياقان بتخزين محلي منفصل) على الخادم الحقيقي.
   لا تتوفر حزمة socket.io هنا، فنستعمل جسراً SSE بنفس عقد الأحداث (to/except/rooms) — منطق الخادم وrealtime.js هما الحقيقيان. */
const http = require('node:http');
const path = require('node:path');
const { open } = require('../store');
const { createApp } = require('../app');
const { FakeIO } = require('../testutil/fakeio');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');

const SHIM = `window.io = function (url, opts) {
  const h = {}, a = opts.auth, q = new URLSearchParams({ role: a.role, doctorId: a.doctorId || '', userId: a.userId || '', cid: a.clientId });
  const es = new EventSource('/__sse?' + q);
  const s = { on(ev, fn) { h[ev] = fn; } };
  es.onopen = () => h.connect && h.connect();
  es.onerror = () => h.disconnect && h.disconnect();
  ['doc:upsert', 'doc:remove', 'snapshot:stale', 'patient:routed'].forEach(ev => es.addEventListener(ev, e => h[ev] && h[ev](JSON.parse(e.data))));
  return s;
};`;

(async () => {
  const store = open(), io = new FakeIO(), root = path.resolve(__dirname, '..', '..');
  const app = createApp({ store, io, root });
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/socket.io/socket.io.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(SHIM); }
    if (u.pathname === '/__sse') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const auth = { role: u.searchParams.get('role'), doctorId: u.searchParams.get('doctorId'), userId: u.searchParams.get('userId'), clientId: u.searchParams.get('cid') };
      const sock = io.connect(auth, (ev, p) => res.write(`event: ${ev}\ndata: ${JSON.stringify(p)}\n\n`)); app.onConnection(sock);
      res.write(': hi\n\n'); req.on('close', () => { sock.gone = true; }); return;
    }
    app.handler(req, res);
  });
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const errors = [], notFound = [];
  const device = async (user, page) => {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 800 } }); const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(user + ': ' + e.message));
    p.on('response', r => { if (r.status() === 404) notFound.push(r.url().replace(base, '')); });
    // «Failed to load resource» = رفض 409 المقصود من الخادم (يُسجَّل تلقائياً من المتصفح)؛ أخطاء الكود الحقيقية تأتي عبر pageerror
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|EventSource/.test(m.text())) errors.push(user + ' console: ' + m.text()); });
    await p.goto(base + '/login.html'); await p.waitForFunction(() => typeof login === 'function');
    await p.evaluate(u => login(u, u), user);
    await p.goto(base + '/' + page); return p;
  };
  const results = [];
  const check = (name, ok, extra = '') => { results.push(ok); console.log((ok ? '✓ ' : '✗ ') + name + (extra ? '  ' + extra : '')); };
  try {
    const rec = await device('reception', 'dashboard.html');
    await rec.waitForFunction(() => window.RT && RT.connected, null, { timeout: 8000 });
    check('أول اتصال: رُفعت البيانات المرجعية (أطباء/عيادات) للخادم', store.count('doctors') === 3 && store.count('clinics') === 3);
    await rec.evaluate(() => seedDemoData());                                  // زر «بيانات تجريبية» في لوحة المدير: يُنشئ مرضى ومواعيد اليوم
    for (let i = 0; i < 50 && store.count('appointments') < 7; i++) await new Promise(r => setTimeout(r, 100));
    check('مواعيد ومرضى أُنشئوا على جهاز الاستقبال وصلوا للخادم', store.count('appointments') >= 7 && store.count('patients') >= 4, `(${store.count('appointments')} موعداً، ${store.count('patients')} مرضى)`);

    await rec.goto(base + '/appointments.html'); await rec.waitForFunction(() => window.RT && RT.connected, null, { timeout: 8000 });
    const tv = await device('reception', 'queue.html');
    await tv.waitForFunction(() => window.RT && RT.connected, null, { timeout: 8000 });
    check('شاشة الطابور (جهاز آخر) تعمل بالاتصال اللحظي', await tv.locator('#qUpd').innerText().then(t => /لحظياً/.test(t)));

    const doc = await device('doctor1', 'myday.html');
    await doc.waitForFunction(() => window.RT && RT.connected, null, { timeout: 8000 });

    // موعد اليوم الأول لطبيب 1 غير الحاضر
    const target = await rec.evaluate(() => { const a = DB.get('appointments').filter(a => a.date === today() && String(a.doctor) === '1' && a.status === 'محجوز' && !a.bookingRef).sort((x, y) => x.time.localeCompare(y.time))[0]; return a && { id: a.id, time: a.time }; });
    const before = await tv.locator('.qd-card[data-doc="1"] .qd-cell.nxt .qd-no').innerText().catch(() => '—');
    // الزمن من لحظة «حضر» إلى ظهورها على الشاشة الأخرى
    const t0 = Date.now();
    await rec.evaluate(id => setStatus(id, 'تم الحضور'), target.id);
    await tv.waitForFunction(() => { const el = document.querySelector('.qd-card[data-doc="1"] .qd-cell.nxt .qd-no'); return el && !el.classList.contains('none'); }, null, { timeout: 2500 });
    const ms = Date.now() - t0;
    const after = await tv.locator('.qd-card[data-doc="1"] .qd-cell.nxt .qd-no').innerText();
    check('«حضر» في الاستقبال → تحديث شاشة الطابور على جهاز آخر', ms < 1500, `(من «${before}» إلى «${after}» خلال ${ms}ms؛ الاستعلام الدوري كان سيستغرق حتى 3000ms)`);
    check('غرفة الطبيب (جهاز ثالث) رأت وصول المريض', await doc.evaluate(id => DB.find('appointments', id).status, target.id) === 'تم الحضور');
    check('إشعار «وصل المريض» ظهر في جرس الطبيب', await doc.evaluate(() => DB.get('notifs').some(n => /وصل المريض/.test(n.text))));

    // قفل الفتحة: حجز على فتحة مأخوذة
    const slot = await rec.evaluate(() => { const a = DB.get('appointments').find(a => a.status !== 'ملغي' && a.status !== 'لم يحضر'); return { doctor: a.doctor, date: a.date, time: a.time }; });
    const clash = await rec.evaluate(s => RT.book(Object.assign({ patient: 2, status: 'محجوز', source: 'reception' }, s)), slot);
    check('الحجز على فتحة مشغولة يُرفض من الخادم', !clash.ok && clash.code === 'SLOT_TAKEN', `(${clash.message})`);

    // سباق حجز حقيقي من جهازين على فتحة حرّة
    const free = { doctor: 2, date: await rec.evaluate(() => today()), time: '23:30' };
    const [r1, r2] = await Promise.all([rec, tv].map(p => p.evaluate(s => RT.book(Object.assign({ patient: 1, status: 'محجوز', source: 'reception' }, s)), free)));
    check('جهازان يحجزان الفتحة نفسها معاً → ينجح واحد فقط', [r1, r2].filter(r => r.ok).length === 1, `(${r1.ok ? 'الاستقبال' : 'الطابور'} فاز)`);

    // واجهة النموذج: نفس السيناريو من نموذج الحجز الحقيقي
    await rec.reload(); await rec.waitForFunction(() => window.RT && RT.connected);
    const ui = await rec.evaluate(async s => {
      $('aPat').value = '2'; $('aDate').value = s.date; $('aTime').value = s.time;
      const o = document.createElement('option'); o.value = s.doctor; o.textContent = 'x'; $('aDoc').appendChild(o); $('aDoc').value = String(s.doctor);
      $('saveBtn').click(); await new Promise(r => setTimeout(r, 1200));
      return { msg: $('msg').textContent, mine: DB.get('appointments').filter(a => String(a.doctor) === String(s.doctor) && a.date === s.date && a.time === s.time).length };
    }, slot);
    check('نموذج الحجز يعرض رسالة الرفض ولا يحفظ نسخة محلية', /حُجزت للتو/.test(ui.msg) && ui.mine === 1, `(الرسالة: ${ui.msg})`);

    check('لا أخطاء JavaScript في أي صفحة', errors.length === 0, errors.join(' | '));
    check('لا ملفات مفقودة (404) سوى الأيقونة', notFound.every(u => /favicon/.test(u)), notFound.join(' ، '));
  } finally { await browser.close(); server.close(); }
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
