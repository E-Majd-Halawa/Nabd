'use strict';
/* ==========================================================
   app.js — واجهة REST + بث اللحظي (Socket.io يُحقن من الخارج ليسهل الاختبار)
   الأحداث:  doc:upsert {tbl, doc, src}   doc:remove {tbl, id, src}   patient:routed {appt, doctor}
   الخصوصية: تُحجب الحقول حسب الدور بنفس جداول js/permissions.js (مصدر واحد)، والطبيب لا يصله إلا مرضاه.
   ملاحظة أمنية: هوية العميل (الدور/الطبيب) هنا مُدَّعاة من المتصفح لأن تسجيل الدخول ما زال في الواجهة.
   كل الاعتماد عليها في دالة identify() فقط — استبدلها بـ JWT/جلسة عند نقل المصادقة للخادم.
   ========================================================== */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { StoreError } = require('./store');
const { createBooking } = require('./booking');

const VISIT_CLINICAL = ['complaint', 'history', 'vitals', 'diagnosis', 'notes', 'followUp'];
const ATTENDED = 'تم الحضور';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

function loadAccess(root) {
  const src = fs.readFileSync(path.join(root, 'js', 'permissions.js'), 'utf8');
  return vm.runInNewContext(src + '\n;({ FA: typeof FIELD_ACCESS === "undefined" ? {} : FIELD_ACCESS })', {}).FA;
}

// هوية العميل (انظر الملاحظة أعلاه)
const identify = src => ({
  role: String(src.role || ''), doctorId: src.doctorId ? Number(src.doctorId) : null,
  userId: src.userId ? String(src.userId) : '', clientId: String(src.clientId || ''),
});

// حقول الطبيب العامة: الصورة data:image صغيرة فقط (لا روابط خارجية)، والنبذة نص مقصوص
const publicPhoto = v => (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 400e3) ? v : '';
const clip = (v, n) => String(v == null ? '' : v).slice(0, n);

const SITE_FILES = new Set(['index.html', 'style.css', 'script.js', 'icons.js']);   // صفحة الهبوط (نبض) فقط، لا بقية مجلد المشروع

function createApp({ store, io, root, siteRoot = null, publicOrigin = '*', bookLimit = { max: 6, windowMs: 10 * 60e3 }, trustProxy = false, log = () => {} }) {
  const FA = loadAccess(root);
  const governed = ent => new Set([].concat(...Object.values(FA[ent] || {}).map(l => l.filter(x => x !== '*'))));
  const PT_GOV = governed('patient');

  /* ---- إسقاط السجل حسب دور المستلم ---- */
  function project(tbl, doc, ctx) {
    if (tbl === 'visits') {
      const allowed = (FA.visit || {})[ctx.role] || [];
      const own = ctx.role !== 'doctor' || Number(ctx.doctorId) === Number(doc.doctor);
      const full = allowed.includes('*') && own;
      if (full) return doc;
      const o = {};
      for (const k of Object.keys(doc)) if (!VISIT_CLINICAL.includes(k) || allowed.includes(k)) o[k] = doc[k];
      return o;
    }
    if (tbl === 'patients') {
      const allowed = (FA.patient || {})[ctx.role] || [];
      if (allowed.includes('*')) return doc;
      const o = {};
      for (const k of Object.keys(doc)) if (k === 'id' || k === '_v' || !PT_GOV.has(k) || allowed.includes(k)) o[k] = doc[k];
      return o;
    }
    return doc;
  }
  const canSeePatient = (ctx, pid) => ctx.role !== 'doctor' || store.patientIdsOfDoctor(ctx.doctorId || 0).has(Number(pid));

  function snapshotFor(ctx) {
    const tables = {};
    for (const tbl of ['appointments', 'visits', 'patients', 'doctors', 'clinics', 'specialties', 'services', 'settings']) {
      let rows = store.list(tbl);
      if (ctx.role === 'doctor') {
        if (tbl === 'appointments' || tbl === 'visits') rows = rows.filter(r => Number(r.doctor) === Number(ctx.doctorId));   // الطبيب: مواعيده وزياراته فقط
        if (tbl === 'patients') { const ids = store.patientIdsOfDoctor(ctx.doctorId || 0); rows = rows.filter(r => ids.has(Number(r.id))); }
      }
      tables[tbl] = rows.map(r => project(tbl, r, ctx));
    }
    return tables;
  }

  /* ---- البث ---- */
  // الغرف: كل دور = غرفة، كل طبيب = doc:<id>. الموعد (بلا بيانات سريرية) يصل للجميع إلا الطبيب الآخر.
  function publishDoc(tbl, doc, src, prev) {
    if (!io) return;
    const ev = 'doc:upsert';
    if (tbl === 'appointments') {
      io.to(['admin', 'reception', 'pharmacist', 'lab', 'purchasing', 'doc:' + doc.doctor]).emit(ev, { tbl, doc, src });
      if (prev && prev.doctor != null && Number(prev.doctor) !== Number(doc.doctor))      // نُقل لطبيب آخر: أبلغ الطبيب السابق
        io.to('doc:' + prev.doctor).emit(ev, { tbl, doc, src });
      // المريض يصل لطبيب هذا الموعد (قد لا يعرفه بعد)
      const p = store.get('patients', doc.patient);
      if (p) io.to('doc:' + doc.doctor).emit(ev, { tbl: 'patients', doc: project('patients', p, { role: 'doctor', doctorId: doc.doctor }), src });
      if (prev && prev.status !== ATTENDED && doc.status === ATTENDED)
        io.to(['doc:' + doc.doctor, 'admin', 'reception']).emit('patient:routed', { appt: doc.id, doctor: doc.doctor, patient: doc.patient, at: new Date().toISOString(), src });
      return;
    }
    if (tbl === 'visits') {            // ثلاث صيغ: كاملة (المدير + الطبيب صاحبها)، تشخيص فقط (الصيدلاني)، وبلا سريري (الباقي)
      const own = 'doc:' + doc.doctor;
      io.to(['admin', own]).emit(ev, { tbl, doc: project(tbl, doc, { role: 'admin' }), src });
      io.to('pharmacist').emit(ev, { tbl, doc: project(tbl, doc, { role: 'pharmacist' }), src });
      io.except(['admin', own, 'pharmacist']).emit(ev, { tbl, doc: project(tbl, doc, { role: 'reception' }), src });
      return;
    }
    if (tbl === 'patients') {
      const rooms = ['admin', 'reception', 'pharmacist', 'lab'].concat(store.doctorsOfPatient(doc.id).map(d => 'doc:' + d));
      for (const r of rooms) {
        const ctx = r.startsWith('doc:') ? { role: 'doctor', doctorId: Number(r.slice(4)) } : { role: r };
        io.to(r).emit(ev, { tbl, doc: project(tbl, doc, ctx), src });
      }
      return;
    }
    io.emit(ev, { tbl, doc, src });   // أطباء/عيادات/تخصصات: بيانات مرجعية غير حساسة
  }
  const publishRemove = (tbl, id, src) => io && io.emit('doc:remove', { tbl, id: Number(id), src });

  /* ---- معالجة الطلبات ---- */
  const fail = (res, status, body) => send(res, status, body);
  function send(res, status, body) {
    const s = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(s);
  }
  const readJson = (req, max = 8e6) => new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new StoreError('TOO_BIG')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(new StoreError('BAD_JSON')); } });
    req.on('error', reject);
  });
  const HTTP_CODE = { SLOT_TAKEN: 409, CONFLICT: 409, ID_TAKEN: 409, VISIT_EXISTS: 409, NOT_FOUND: 404, BAD_TABLE: 400, BAD_JSON: 400, TOO_BIG: 413 };

  /* ---- الحجز العام (صفحة نبض): بلا تسجيل دخول، لذلك: حجم صغير + حد معدّل لكل عنوان + تحقق كامل في booking.js ---- */
  const hits = new Map();
  const clientIp = req => (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  function overLimit(ip) {
    const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < bookLimit.windowMs);
    if (list.length >= bookLimit.max) { hits.set(ip, list); return true; }
    list.push(now); hits.set(ip, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < bookLimit.windowMs)) hits.delete(k);
    return false;
  }
  const cors = res => { res.setHeader('access-control-allow-origin', publicOrigin); res.setHeader('access-control-allow-methods', 'POST, GET, OPTIONS'); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('vary', 'origin'); };
  async function publicApi(req, res, url) {
    cors(res);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const parts = url.pathname.split('/').filter(Boolean);            // ['api','public', action]
    try {
      if (req.method === 'POST' && parts[2] === 'book') {
        if (overLimit(clientIp(req))) return send(res, 429, { ok: false, error: 'rate' });
        const r = createBooking(store, await readJson(req, 20e3));
        if (!r.ok) return send(res, r.error === 'name' || r.error === 'phone' ? 422 : 409, { ok: false, error: r.error });
        if (r.created) publishDoc('patients', r.patient, 'web', null);
        publishDoc('appointments', r.appt, 'web', null);
        if (io) io.to(['reception', 'admin']).emit('booking:new', { ref: r.ref, patient: r.patient.id, appt: r.appt.id, name: r.patient.name, date: r.date, time: r.time });
        log('حجز أونلاين', r.ref, r.date, r.time);
        return send(res, 200, { ok: true, ref: r.ref, doctor: r.doctor, date: r.date, time: r.time, matched: r.matched });
      }
      if (req.method === 'GET' && parts[2] === 'doctors') {   // الأطباء الفعّالون + التخصصات لصفحة نبض: لوحة التحكم هي المصدر الوحيد للأسماء والأقسام
        const specs = new Map(store.list('specialties').map(s => [String(s.id), s.name]));
        const st = store.get('settings', 1) || {}, specName = id => specs.get(String(id)) || '';
        return send(res, 200, { ok: true,
          site: { phone: clip(st.phone, 40), hours: clip(st.hours, 120), hoursEn: clip(st.hoursEn, 120), open: Number.isInteger(st.open) ? st.open : null, close: Number.isInteger(st.close) ? st.close : null },
          services: store.list('services').filter(x => x.showOnSite === true).map(x => ({
            id: x.id, name: clip(x.name, 80), nameEn: clip(x.nameEn, 80), desc: clip(x.desc, 400), descEn: clip(x.descEn, 400),
            icon: clip(x.icon, 8), price: Number(x.price) || 0, specialty: specName(x.specialty) })),
          specialties: store.list('specialties').map(s => ({ id: s.id, name: s.name, nameEn: s.nameEn || '' })),
          doctors: store.list('doctors').filter(d => d.active !== false).map(d => ({
            id: d.id, name: d.name, nameEn: d.nameEn || '', specialty: specs.get(String(d.specialty)) || '',
            photo: publicPhoto(d.photo), bio: clip(d.bio, 1200), bioEn: clip(d.bioEn, 1200) })) });
      }
      return send(res, 404, { ok: false, error: 'NO_ROUTE' });
    } catch (e) {
      if (e instanceof StoreError) return send(res, HTTP_CODE[e.code] || 400, { ok: false, error: e.code });
      log('Public API error', e);
      return send(res, 500, { ok: false, error: 'fail' });
    }
  }

  async function api(req, res, url) {
    if (url.pathname.startsWith('/api/public/')) return publicApi(req, res, url);
    const ctx = identify({
      role: req.headers['x-role'], doctorId: req.headers['x-doctor-id'], userId: req.headers['x-user-id'], clientId: req.headers['x-client-id'],
    });
    const parts = url.pathname.split('/').filter(Boolean);            // ['api', tbl, id?, action?]
    try {
      if (req.method === 'GET' && parts[1] === 'health') { cors(res); return send(res, 200, { ok: true, booking: true }); }
      if (req.method === 'GET' && parts[1] === 'snapshot') return send(res, 200, { tables: snapshotFor(ctx) });

      if (req.method === 'POST' && parts[1] === 'import') {
        const body = await readJson(req), out = {};
        if (ctx.role !== 'admin' && ctx.role !== 'reception') return send(res, 200, { imported: {} });   // الاستيراد الأولي من حسابات الإدارة/الاستقبال فقط
        for (const [tbl, docs] of Object.entries(body.tables || {})) out[tbl] = store.importIfEmpty(tbl, Array.isArray(docs) ? docs : []).imported;
        if (io && Object.values(out).some(Boolean)) io.emit('snapshot:stale', { src: ctx.clientId });
        return send(res, 200, { imported: out });
      }

      const tbl = parts[1], id = parts[2];
      if (req.method === 'POST' && !id) {
        const body = await readJson(req);
        const doc = store.insert(tbl, body.doc || {}, { forceNewId: !!body.forceNewId });
        publishDoc(tbl, doc, ctx.clientId, null);
        return send(res, 201, { doc });
      }
      if (req.method === 'PATCH' && id) {
        const body = await readJson(req);
        const r = store.update(tbl, id, body.patch || {}, body.v);
        if (!r.noop) publishDoc(tbl, r.doc, ctx.clientId, r.prev);
        return send(res, 200, { doc: r.doc, noop: !!r.noop });
      }
      if (req.method === 'DELETE' && id) {
        const r = store.remove(tbl, id, url.searchParams.get('v'));
        if (r.removed) publishRemove(tbl, id, ctx.clientId);
        return send(res, 200, { ok: true });
      }
      return fail(res, 404, { error: 'NO_ROUTE' });
    } catch (e) {
      if (e instanceof StoreError) {
        const body = { error: e.code };
        for (const k of ['holder', 'current', 'suggestedId']) if (e[k] !== undefined) body[k] = e[k];
        return send(res, HTTP_CODE[e.code] || 400, body);
      }
      log('API error', e);
      return send(res, 500, { error: 'SERVER_ERROR' });
    }
  }

  /* ---- الملفات الثابتة (الواجهة نفسها) ---- */
  function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname); if (rel === '/') rel = '/login.html';
    if (siteRoot && (rel === '/site' || rel.startsWith('/site/'))) {   // صفحة نبض من نفس الخادم: /site/ — فيعمل الحجز بدون CORS
      let f = rel.slice('/site'.length).replace(/^\/+/, '');
      if (f.startsWith('ClinicWeb/')) { rel = '/' + f.slice('ClinicWeb/'.length); }   // روابط الهبوط إلى النظام (ClinicWeb/...)
      else {
        if (!f) f = 'index.html';
        if (!SITE_FILES.has(f)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
        return fs.readFile(path.join(siteRoot, f), (err, buf) => {
          if (err) { res.writeHead(404); return res.end('Not found'); }
          res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(buf);
        });
      }
    }
    const file = path.normalize(path.join(root, rel));
    if (!file.startsWith(root + path.sep) || file.startsWith(path.join(root, 'server') + path.sep) || file.includes(path.sep + '.'))
      { res.writeHead(404); return res.end('Not found'); }              // لا نخدم مجلد الخادم ولا الملفات المخفية
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(buf);
    });
  }

  const handler = (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, url);
  };

  /* ---- اتصال Socket.io: الانضمام للغرف حسب الدور ---- */
  function onConnection(socket) {
    const ctx = identify(socket.handshake.auth || {});
    if (!ctx.role) return socket.disconnect(true);
    socket.join(ctx.role);
    if (ctx.role === 'doctor' && ctx.doctorId) socket.join('doc:' + ctx.doctorId);
    log('socket', socket.id, ctx.role);
  }
  return { handler, onConnection, project, snapshotFor };
}

module.exports = { createApp };
