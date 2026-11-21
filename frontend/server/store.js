'use strict';
/* ==========================================================
   store.js — طبقة البيانات (SQLite) للمواعيد والزيارات
   - OCC: كل سجل له version؛ لا يُكتب التعديل إلا إذا طابق الإصدار الذي قرأه العميل.
   - قفل الفتحة الزمنية: فهرس فريد (طبيب + تاريخ + وقت) على المواعيد الفعّالة فقط،
     والفحص + الكتابة داخل BEGIN IMMEDIATE، فيستحيل حجزان لنفس الفتحة حتى مع طلبين متزامنين أو عمليتين.
   لا تعتمد على أي حزمة خارجية (node:sqlite مدمجة في Node 22+).
   ========================================================== */
const { DatabaseSync } = require('node:sqlite');

// الجداول المتزامنة: المواعيد والزيارات (السجل المرجعي) + بيانات العرض اللازمة لشاشات الطابور (مرضى/أطباء/عيادات/تخصصات)
const TABLES = new Set(['appointments', 'visits', 'patients', 'doctors', 'clinics', 'specialties', 'services', 'settings']);
const INACTIVE = new Set(['ملغي', 'لم يحضر']);   // موعد لا يشغل وقت الطبيب (مطابق لـ apptInactive في الواجهة)

class StoreError extends Error {
  constructor(code, extra) { super(code); this.code = code; Object.assign(this, extra); }
}

function open(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS docs (
      tbl     TEXT    NOT NULL,
      id      INTEGER NOT NULL,
      version INTEGER NOT NULL,
      data    TEXT    NOT NULL,
      doctor  INTEGER,
      date    TEXT,
      time    TEXT,
      appt    INTEGER,
      patient INTEGER,
      active  INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (tbl, id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_slot
      ON docs (doctor, date, time) WHERE tbl = 'appointments' AND active = 1;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_visit_appt
      ON docs (appt) WHERE tbl = 'visits' AND appt IS NOT NULL;
    CREATE TABLE IF NOT EXISTS seq (tbl TEXT PRIMARY KEY, n INTEGER NOT NULL);
  `);

  const q = {
    get:    db.prepare('SELECT * FROM docs WHERE tbl = ? AND id = ?'),
    list:   db.prepare('SELECT * FROM docs WHERE tbl = ? ORDER BY id'),
    count:  db.prepare('SELECT COUNT(*) AS n FROM docs WHERE tbl = ?'),
    ins:    db.prepare('INSERT INTO docs (tbl,id,version,data,doctor,date,time,appt,patient,active) VALUES (?,?,?,?,?,?,?,?,?,?)'),
    upd:    db.prepare('UPDATE docs SET version=version+1, data=?, doctor=?, date=?, time=?, appt=?, patient=?, active=? WHERE tbl=? AND id=? AND version=?'),
    del:    db.prepare('DELETE FROM docs WHERE tbl=? AND id=? AND version=?'),
    seqGet: db.prepare('SELECT n FROM seq WHERE tbl = ?'),
    seqSet: db.prepare('INSERT INTO seq (tbl,n) VALUES (?,?) ON CONFLICT(tbl) DO UPDATE SET n = excluded.n'),
    slot:   db.prepare("SELECT id FROM docs WHERE tbl='appointments' AND active=1 AND doctor=? AND date=? AND time=? AND id<>?"),
    byAppt: db.prepare("SELECT * FROM docs WHERE tbl='visits' AND appt=?"),
    docsOfPatient: db.prepare("SELECT DISTINCT doctor FROM docs WHERE tbl IN ('appointments','visits') AND patient=? AND doctor IS NOT NULL"),
    patientsOfDoc: db.prepare("SELECT DISTINCT patient FROM docs WHERE tbl IN ('appointments','visits') AND doctor=? AND patient IS NOT NULL"),
  };

  const toDoc = r => r && Object.assign(JSON.parse(r.data), { id: r.id, _v: r.version });
  const cols = (tbl, d) => [
    tbl === 'appointments' || tbl === 'visits' ? (d.doctor == null ? null : Number(d.doctor)) : null,
    tbl === 'appointments' ? d.date || null : null, tbl === 'appointments' ? d.time || null : null,
    tbl === 'visits' && d.appt != null ? Number(d.appt) : null,
    (tbl === 'appointments' || tbl === 'visits') && d.patient != null ? Number(d.patient) : null,
    tbl === 'appointments' && INACTIVE.has(d.status) ? 0 : 1,
  ];
  const clean = d => { const o = Object.assign({}, d); delete o._v; return o; };

  // معاملة كتابة واحدة: BEGIN IMMEDIATE يأخذ قفل الكتابة فوراً فلا تتداخل عمليتا حجز
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
  }
  const need = tbl => { if (!TABLES.has(tbl)) throw new StoreError('BAD_TABLE'); };
  const nextSeq = tbl => {
    const s = q.seqGet.get(tbl), m = db.prepare('SELECT COALESCE(MAX(id),0) AS m FROM docs WHERE tbl=?').get(tbl).m;
    return Math.max(s ? s.n : 0, m) + 1;
  };
  const slotHolder = (d, selfId) => (d.doctor == null || !d.date || !d.time) ? null : q.slot.get(Number(d.doctor), d.date, d.time, selfId);

  // تحويل أخطاء القيود إلى أخطاء مفهومة (مع الفحص المسبق لنعرف صاحب الفتحة)
  function mapErr(e, tbl, d) {
    const m = String(e && e.message || '');
    if (/uq_slot|docs\.doctor, docs\.date, docs\.time/.test(m)) {
      const h = slotHolder(d, d.id == null ? -1 : d.id);
      return new StoreError('SLOT_TAKEN', { holder: h ? h.id : null });
    }
    if (/uq_visit_appt|docs\.appt/.test(m)) {
      const r = q.byAppt.get(Number(d.appt));
      return new StoreError('VISIT_EXISTS', { current: toDoc(r) });
    }
    if (/docs\.tbl, docs\.id|PRIMARY/.test(m)) return new StoreError('ID_TAKEN', { suggestedId: nextSeq(tbl) });
    return e;
  }

  return {
    db,
    list(tbl) { need(tbl); return q.list.all(tbl).map(toDoc); },
    get(tbl, id) { need(tbl); return toDoc(q.get.get(tbl, Number(id))); },
    count(tbl) { return q.count.get(tbl).n; },
    doctorsOfPatient(pid) { return q.docsOfPatient.all(Number(pid)).map(r => r.doctor); },
    patientIdsOfDoctor(did) { return new Set(q.patientsOfDoc.all(Number(did)).map(r => r.patient)); },

    // إنشاء: يعطي الخادم id جديداً إن لم يُرسل. يفشل بـ SLOT_TAKEN / ID_TAKEN / VISIT_EXISTS
    insert(tbl, input, { forceNewId = false } = {}) {
      need(tbl);
      return tx(() => {
        const d = clean(input);
        if (forceNewId || d.id == null) d.id = nextSeq(tbl);
        d.id = Number(d.id);
        try { q.ins.run(tbl, d.id, 1, JSON.stringify(d), ...cols(tbl, d)); }
        catch (e) { throw mapErr(e, tbl, d); }
        q.seqSet.run(tbl, Math.max(d.id, (q.seqGet.get(tbl) || { n: 0 }).n));
        return Object.assign(d, { _v: 1 });
      });
    },

    // تعديل بتفاؤلية: baseVersion = الإصدار الذي بنى عليه العميل تعديله
    update(tbl, id, patch, baseVersion) {
      need(tbl);
      return tx(() => {
        const row = q.get.get(tbl, Number(id));
        if (!row) throw new StoreError('NOT_FOUND');
        const cur = toDoc(row), p = clean(patch); delete p.id;
        if (Number(baseVersion) !== row.version) {
          // الحالة المطلوبة متحققة أصلاً (مثلاً موظفان ضغطا «حضر» معاً): ليس تعارضاً حقيقياً
          if (p.status !== undefined && p.status === cur.status) return { doc: cur, noop: true };
          throw new StoreError('CONFLICT', { current: cur });
        }
        const next = Object.assign(clean(cur), p, { id: cur.id });
        let r;
        try { r = q.upd.run(JSON.stringify(next), ...cols(tbl, next), tbl, cur.id, row.version); }
        catch (e) { const m = mapErr(e, tbl, next); if (m.code === 'SLOT_TAKEN') m.current = cur; throw m; }
        if (r.changes !== 1) throw new StoreError('CONFLICT', { current: toDoc(q.get.get(tbl, cur.id)) });
        return { doc: Object.assign(next, { _v: row.version + 1 }), prev: cur };
      });
    },

    remove(tbl, id, baseVersion) {
      need(tbl);
      return tx(() => {
        const row = q.get.get(tbl, Number(id));
        if (!row) return { gone: true };
        if (Number(baseVersion) !== row.version) throw new StoreError('CONFLICT', { current: toDoc(row) });
        q.del.run(tbl, row.id, row.version);
        return { removed: toDoc(row) };
      });
    },

    // أول استيراد فقط: لا يعمل إلا إذا كان الجدول فارغاً (يحافظ على أرقام السجلات)
    importIfEmpty(tbl, docs) {
      need(tbl);
      return tx(() => {
        if (q.count.get(tbl).n) return { imported: 0 };
        let n = 0, max = 0;
        for (const x of docs) {
          const d = clean(x); if (d.id == null) continue; d.id = Number(d.id);
          try { q.ins.run(tbl, d.id, 1, JSON.stringify(d), ...cols(tbl, d)); n++; max = Math.max(max, d.id); }
          catch (e) { /* سجل مكرر/متعارض في بيانات قديمة: يُتخطى */ }
        }
        q.seqSet.run(tbl, max);
        return { imported: n };
      });
    },
    close() { db.close(); },
  };
}

module.exports = { open, StoreError, TABLES, INACTIVE };
