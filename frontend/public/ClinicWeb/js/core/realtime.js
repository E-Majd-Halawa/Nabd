'use strict';
/* ==========================================================
   realtime.js — الاتصال اللحظي (Socket.io) + مزامنة المواعيد والزيارات مع الخادم
   - يعمل فقط عندما تُفتح الواجهة من الخادم (http) ويكون المستخدم مسجّلاً. عند فتحها من file:// يبقى النظام محلياً كما كان.
   - الكتابة: تُحفظ محلياً فوراً (واجهة سريعة) ثم تُرسل للخادم مع رقم الإصدار (OCC).
     رفض الخادم (تعارض / فتحة محجوزة) يُرجع السجل لحالته الصحيحة ويُظهر رسالة.
   - القراءة: أي تغيير يصل من الخادم يُكتب في localStorage ثم يُطلق حدث storage الذي تستمع له الصفحات أصلاً، فتتحدث دون تعديل.
   - الحجز من نموذج الاستقبال: RT.book(rec) — ينتظر قرار الخادم (لا تفاؤلية) لأن الفتحة لا تُقبل إلا بعد قفلها هناك.
   ========================================================== */
(function (root) {
  const SYNCED = ['appointments', 'visits', 'patients', 'doctors', 'clinics', 'specialties', 'services', 'settings'];
  const MSG = {
    SLOT_TAKEN: 'هذه الفتحة حُجزت للتو لمريض آخر — اختر وقتاً آخر',
    CONFLICT: 'عدّل مستخدم آخر هذا السجل قبل حفظك — حُدّثت الشاشة، أعد المحاولة',
    GONE: 'حُذف هذا السجل من مستخدم آخر',
    OFFLINE: 'تعذّر الاتصال بالخادم — لم يُحفظ التغيير على الخادم',
  };
  const strip = d => { const o = Object.assign({}, d); delete o._v; return o; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function create(env) {
    const { DB, fetchFn, ioFn, baseUrl = '', notify = () => {}, identity, emitChange = () => {}, setTimer = setTimeout } = env;
    const raw = { insert: DB.insert, update: DB.update, remove: DB.remove, set: DB.set };
    const listeners = {};
    const RT = {
      active: false, connected: false, clientId: env.clientId || Math.random().toString(36).slice(2, 10),
      on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    };
    const fire = (ev, p) => (listeners[ev] || []).forEach(fn => { try { fn(p); } catch (e) { /* مستمع معطوب لا يوقف البقية */ } });
    let applying = false, sock = null, helloRun = null;
    const chains = new Map(), failed = [];
    const touched = new Set();

    const synced = t => SYNCED.includes(t);
    const gate = t => RT.active && !applying && synced(t);
    const touch = t => { touched.add(t); if (touched.size === 1) setTimer(() => { const l = [...touched]; touched.clear(); l.forEach(emitChange); }, 0); };
    const quiet = fn => { const p = applying; applying = true; try { return fn(); } finally { applying = p; } };

    /* ---------- HTTP ---------- */
    async function api(method, url, body) {
      const me = identity();
      const res = await fetchFn(baseUrl + url, {
        method, body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'content-type': 'application/json', 'x-role': me.role, 'x-doctor-id': me.doctorId || '', 'x-user-id': me.id || '', 'x-client-id': RT.clientId },
      });
      let json = {}; try { json = await res.json(); } catch (e) { /* جسم فارغ */ }
      return { status: res.status, body: json };
    }
    // إعادة محاولة لأخطاء الشبكة/الخادم فقط (409/404 قرارات نهائية)
    async function send(method, url, body) {
      let last;
      for (let i = 0; i < 4; i++) {
        try { const r = await api(method, url, body); if (r.status < 500) return r; last = r; }
        catch (e) { last = { status: 0, body: { error: 'OFFLINE' } }; }
        await sleep(300 * 2 ** i);
      }
      return last;
    }

    /* ---------- تطبيق حالة الخادم محلياً (بلا إرسال راجع) ---------- */
    function applyDoc(t, doc) {
      const arr = DB.get(t), i = arr.findIndex(x => String(x.id) === String(doc.id));
      if (i >= 0 && arr[i]._v != null && doc._v <= arr[i]._v) return false;      // لدينا نسخة أحدث أو مماثلة
      if (i >= 0) arr[i] = doc; else arr.push(doc);
      quiet(() => raw.set.call(DB, t, arr)); touch(t); return true;
    }
    function dropLocal(t, id) { const arr = DB.get(t), n = arr.filter(x => String(x.id) !== String(id)); if (n.length !== arr.length) { quiet(() => raw.set.call(DB, t, n)); touch(t); } }
    // إجبار نسخة الخادم (تراجع عن تعديل مرفوض)
    function forceDoc(t, doc) { const arr = DB.get(t), i = arr.findIndex(x => String(x.id) === String(doc.id)); if (i >= 0) arr[i] = doc; else arr.push(doc); quiet(() => raw.set.call(DB, t, arr)); touch(t); }

    /* ---------- طابور الإرسال (تسلسل لكل سجل) ---------- */
    const enqueue = (t, id, op) => {
      const k = t + ':' + id, prev = chains.get(k) || Promise.resolve();
      const p = prev.then(op).catch(e => { if (root.console) console.error('RT', e); }).finally(() => { if (chains.get(k) === p) chains.delete(k); });
      chains.set(k, p); return p;
    };
    const keep = (op) => { failed.push(op); notify(MSG.OFFLINE, 'err'); };

    async function doInsert(t, id, retryNew) {
      const local = DB.find(t, id); if (!local) return;
      const r = await send('POST', '/api/' + t, { doc: strip(local), forceNewId: !!retryNew });
      if (r.status === 201) { if (String(r.body.doc.id) !== String(id)) remapId(t, id, r.body.doc.id); return forceDoc(t, r.body.doc); }
      const code = r.body && r.body.error;
      if (code === 'ID_TAKEN' && !retryNew) return doInsert(t, id, true);
      if (code === 'VISIT_EXISTS') { dropLocal(t, id); return r.body.current && forceDoc(t, r.body.current); }
      if (code === 'SLOT_TAKEN') { dropLocal(t, id); return notify(MSG.SLOT_TAKEN, 'err'); }
      if (r.status === 0 || r.status >= 500) return keep(() => doInsert(t, id, retryNew));
      dropLocal(t, id); notify(MSG.OFFLINE, 'err');
    }
    async function doUpdate(t, id, patch) {
      const local = DB.find(t, id); if (!local || local._v == null) return;
      const r = await send('PATCH', '/api/' + t + '/' + id, { patch, v: local._v });
      if (r.status === 200) return forceDoc(t, r.body.doc);
      const code = r.body && r.body.error;
      if (code === 'CONFLICT' || code === 'SLOT_TAKEN') { if (r.body.current) forceDoc(t, r.body.current); return notify(MSG[code], 'err'); }
      if (code === 'NOT_FOUND') { dropLocal(t, id); return notify(MSG.GONE, 'err'); }
      if (r.status === 0 || r.status >= 500) return keep(() => doUpdate(t, id, patch));
      notify(MSG.OFFLINE, 'err');
    }
    async function doRemove(t, id, v) {
      if (v == null) return;
      const r = await send('DELETE', '/api/' + t + '/' + id + '?v=' + v);
      if (r.status === 200) return;
      if (r.body && r.body.error === 'CONFLICT') { if (r.body.current) forceDoc(t, r.body.current); return notify(MSG.CONFLICT, 'err'); }
      if (r.status === 0 || r.status >= 500) return keep(() => doRemove(t, id, v));
    }
    // رقم السجل تغيّر (تصادم نادر): حدّث السجل المحلي والإشارات إليه داخل الجداول المتزامنة
    function remapId(t, oldId, newId) {
      quiet(() => {
        raw.set.call(DB, t, DB.get(t).map(x => String(x.id) === String(oldId) ? Object.assign({}, x, { id: newId }) : x));
        const ref = { patients: [['appointments', 'patient'], ['visits', 'patient']], appointments: [['visits', 'appt']] }[t] || [];
        ref.forEach(([tt, f]) => raw.set.call(DB, tt, DB.get(tt).map(x => String(x[f]) === String(oldId) ? Object.assign({}, x, { [f]: newId }) : x)));
      });
    }

    /* ---------- اعتراض كتابات DB ---------- */
    // العمليات الأصلية تستدعي this.set داخلياً، لذا تُنفَّذ بصمت ثم يُدخل الاعتراض عملية الإرسال مرة واحدة
    DB.insert = function (t, obj) { const g = gate(t), rec = quiet(() => raw.insert.call(this, t, obj)); if (g) enqueue(t, rec.id, () => doInsert(t, rec.id)); return rec; };
    DB.update = function (t, id, obj) {
      const g = gate(t), patch = strip(obj); delete patch.id;
      quiet(() => raw.update.call(this, t, id, patch));
      if (g) enqueue(t, id, () => doUpdate(t, id, patch));
    };
    DB.remove = function (t, id) {
      const g = gate(t), before = g ? this.find(t, id) : null;
      quiet(() => raw.remove.call(this, t, id));
      if (before) enqueue(t, id, () => doRemove(t, id, before._v));
    };
    DB.set = function (t, v) {
      if (!gate(t)) return raw.set.call(this, t, v);
      const old = new Map(this.get(t).map(x => [String(x.id), x]));
      quiet(() => raw.set.call(this, t, v));
      const seen = new Set();
      (v || []).forEach(x => {
        const k = String(x.id); seen.add(k); const o = old.get(k);
        if (!o) return enqueue(t, x.id, () => doInsert(t, x.id));
        const patch = {}; Object.keys(x).forEach(f => { if (f !== '_v' && f !== 'id' && JSON.stringify(x[f]) !== JSON.stringify(o[f])) patch[f] = x[f]; });
        Object.keys(o).forEach(f => { if (f !== '_v' && f !== 'id' && !(f in x)) patch[f] = null; });
        if (Object.keys(patch).length) enqueue(t, x.id, () => doUpdate(t, x.id, patch));
      });
      old.forEach((o, k) => { if (!seen.has(k)) enqueue(t, o.id, () => doRemove(t, o.id, o._v)); });
    };

    /* ---------- الحجز (متشائم: لا يُحفظ محلياً قبل قرار الخادم) ---------- */
    RT.book = async function (rec) {
      if (!RT.active) return { ok: false, code: 'LOCAL' };
      const r = await send('POST', '/api/appointments', { doc: strip(rec), forceNewId: true });
      if (r.status === 201) { quiet(() => { applyDoc('appointments', r.body.doc); }); return { ok: true, doc: r.body.doc }; }
      const code = (r.body && r.body.error) || 'OFFLINE';
      return { ok: false, code, holder: r.body && r.body.holder, message: MSG[code] || MSG.OFFLINE };
    };

    /* ---------- المزامنة الأولية وإعادة الاتصال ---------- */
    function localTables() { const t = {}; SYNCED.forEach(n => { t[n] = DB.get(n); }); return t; }
    async function hello() {
      if (helloRun) return helloRun;
      helloRun = (async () => {
        try {
          while (failed.length) { const op = failed.shift(); await op(); }               // أرسل ما فشل أثناء الانقطاع قبل استبدال المحلي
          await Promise.all([...chains.values()]);
          let r = await api('GET', '/api/snapshot');
          if (r.status !== 200) return;
          const empty = x => SYNCED.every(t => !(x.body.tables[t] || []).length), mine = identity().role;
          if ((mine === 'admin' || mine === 'reception') && empty(r) && SYNCED.some(t => DB.get(t).length)) {   // أول تشغيل للخادم: ارفع بيانات هذا المتصفح مرة واحدة
            await api('POST', '/api/import', { tables: localTables() });
            r = await api('GET', '/api/snapshot'); if (r.status !== 200) return;
          }
          quiet(() => SYNCED.forEach(t => { if (r.body.tables[t]) raw.set.call(DB, t, r.body.tables[t]); }));
          SYNCED.forEach(touch);
          RT.connected = true; fire('status', { connected: true });
        } catch (e) { RT.connected = false; fire('status', { connected: false }); }
        finally { helloRun = null; }
      })();
      return helloRun;
    }

    RT.start = function () {
      const me = identity();
      if (!ioFn || !me || !me.role || RT.active) return false;
      RT.active = true;
      sock = ioFn(baseUrl || undefined, { auth: { role: me.role, doctorId: me.doctorId || null, userId: me.id || '', clientId: RT.clientId }, reconnectionDelayMax: 5000 });
      sock.on('connect', hello);
      sock.on('disconnect', () => { RT.connected = false; fire('status', { connected: false }); });
      sock.on('doc:upsert', e => { applyDoc(e.tbl, e.doc); });
      sock.on('doc:remove', e => dropLocal(e.tbl, e.id));
      sock.on('snapshot:stale', e => { if (e.src !== RT.clientId) hello(); });
      sock.on('patient:routed', e => fire('routed', e));
      sock.on('booking:new', e => fire('booking', e));      // حجز جديد من صفحة نبض (الخادم يبثّه للاستقبال/المدير فقط)
      return true;
    };
    RT._hello = hello;
    return RT;
  }

  /* ---------- تشغيل في المتصفح ---------- */
  if (typeof window !== 'undefined' && typeof DB !== 'undefined') {
    const http = /^https?:$/.test(location.protocol);
    let cid; try { cid = sessionStorage.getItem('clinic_cid') || Math.random().toString(36).slice(2, 10); sessionStorage.setItem('clinic_cid', cid); } catch (e) { /* خاص */ }
    const RT = create({
      DB, clientId: cid, fetchFn: window.fetch.bind(window), ioFn: http ? window.io : null,
      identity: () => { const u = typeof me === 'function' ? me() : null; return u ? { id: u.id, role: u.role, doctorId: u.doctorId } : { role: '' }; },
      notify: (m, k) => { if (typeof toast === 'function') toast(m, k || 'err'); },
      emitChange: t => {
        try { window.dispatchEvent(new StorageEvent('storage', { key: 'clinic_' + t })); } catch (e) { window.dispatchEvent(new Event('storage')); }
        window.dispatchEvent(new CustomEvent('clinic:sync', { detail: { table: t } }));
      },
    });
    window.RT = RT;
    document.addEventListener('DOMContentLoaded', () => {
      RT.start();
      // وصول مريض إلى طبيبه: إشعار في جهاز الطبيب نفسه (الإشعارات محلية لكل جهاز)
      RT.on('routed', e => {
        const u = typeof me === 'function' ? me() : null;
        if (!u || u.role !== 'doctor' || String(u.doctorId) !== String(e.doctor) || typeof notifyDoctor !== 'function') return;
        notifyDoctor(e.doctor, { type: 'arrive', text: 'وصل المريض ' + nameOf('patients', e.patient), link: 'myday.html' });
        window.dispatchEvent(new CustomEvent('clinic:routed', { detail: e }));
      });
      // حجز جديد من صفحة نبض: إشعار محلي لهذا المتصفح (الإشعارات لكل جهاز). نتجنّب التكرار بين تبويبات نفس المتصفح برمز الحجز.
      RT.on('booking', e => {
        const u = typeof me === 'function' ? me() : null;
        if (!u || (u.role !== 'reception' && u.role !== 'admin') || typeof notify !== 'function') return;
        if (DB.get('notifs').some(n => n.text && n.text.includes(e.ref))) return;
        notify({ to: u.role, type: 'appt', text: 'حجز أونلاين جديد من الموقع: ' + e.name + ' — ' + e.date + ' ' + e.time + ' (رمز ' + e.ref + ')', link: 'online.html' });
        if (typeof toast === 'function') toast('حجز أونلاين جديد: ' + e.name + ' (' + e.ref + ')', 'ok', { action: 'الحجوزات', ms: 8000, onAction: () => { location.href = 'online.html'; } });
      });
    });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { create, SYNCED, MSG };
})(typeof window !== 'undefined' ? window : globalThis);
