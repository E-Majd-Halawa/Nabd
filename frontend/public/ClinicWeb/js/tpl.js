'use strict';
/* ==========================================================
   tpl.js — منطق قوالب التشخيص والوصفات (مشترك بين visit.js و templates.js)
   الجداول: dxtemplates {doctor,name,complaint,history,diagnosis,notes,followDays}
            rxtemplates {doctor,name,items:[{name,strength,units,freq,days,note}]}
   doctor = رقم الطبيب ← قالب خاص به وحده: لا يراه ولا يستعمله طبيب آخر (حتى المدير لا يعدّله).
   doctor = null  ← «مكتبة العيادة»: قوالب مشتركة يعدّلها المدير ولا تظهر داخل الكشف؛ ينسخ منها الطبيب ما يريد إلى قوالبه.
   ========================================================== */
const TPL_TABLE = { dx: 'dxtemplates', rx: 'rxtemplates' };
const TPL = {
  // قوالب المستخدم الحالي: الطبيب يرى قوالبه هو فقط (لا يختلط معها قوالب أي طبيب آخر ولا المشتركة).
  // المدير (بلا طبيب) يرى المشتركة التي يديرها.
  list(kind) {
    const own = ownDoctor();
    return DB.get(TPL_TABLE[kind])
      .filter(t => own != null ? String(t.doctor) === own : t.doctor == null)
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  },
  // مكتبة العيادة المشتركة: للاطلاع والنسخ إلى قوالب الطبيب (لا تظهر داخل الكشف)
  library(kind) {
    return DB.get(TPL_TABLE[kind]).filter(t => t.doctor == null).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  },
  // اسم فريد ضمن قوالب الطبيب عند النسخ: "اسم (نسخة)" ثم "اسم (نسخة 2)"...
  copyName(kind, base, doctor) {
    const used = new Set(DB.get(TPL_TABLE[kind]).filter(t => String(t.doctor) === String(doctor)).map(t => t.name));
    let n = base + ' (نسخة)', i = 2;
    while (used.has(n)) n = base + ' (نسخة ' + i++ + ')';
    return n;
  },
  canEdit(t) {
    return t.doctor == null ? can('templates.shared') : can('templates.write') && String(t.doctor) === ownDoctor();
  },
  // يحفظ قالباً خاصاً بالطبيب الحالي؛ نفس الاسم يحدّث القائمة الموجودة له
  saveOwn(kind, name, data) {
    const own = ownDoctor(); if (own == null || !can('templates.write')) return null;
    const tb = TPL_TABLE[kind], old = DB.get(tb).find(t => String(t.doctor) === own && t.name === name);
    if (old) { DB.update(tb, old.id, data); return { id: old.id, updated: true }; }
    return { id: DB.insert(tb, Object.assign({ doctor: Number(own), name }, data)).id, updated: false };
  },
  /* ----- تشخيص: يُدرج نص القالب في حقول الكشف دون مسح ما كتبه الطبيب ----- */
  applyDx(t, v) {
    ['complaint', 'history', 'diagnosis', 'notes'].forEach(k => {
      const el = $('ex_' + k), txt = (t[k] || '').trim();
      if (!el || !txt || el.value.includes(txt)) return;
      el.value = el.value.trim() ? el.value.trim() + '\n' + txt : txt;
    });
    const f = $('ex_followUp');
    if (f && !f.value && Number(t.followDays) > 0) {
      const d = new Date(); d.setDate(d.getDate() + Number(t.followDays));
      f.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  },
  /* ----- وصفة: تحويل القالب لأسطر مسودة مع فحوصات الأمان ----- */
  resolveMed(it) {
    const all = DB.get('medicines').filter(m => m.active !== false);
    return all.find(m => m.name === it.name && (!it.strength || m.strength === it.strength)) || all.find(m => m.name === it.name);
  },
  rxLines(t, patient, draft) {
    const lines = [], skipped = [];
    t.items.forEach(it => {
      const m = TPL.resolveMed(it);
      if (!m) return skipped.push(it.name + ' (غير موجود في المخزون)');
      if (medStatus(m).expired) return skipped.push(m.name + ' (منتهي الصلاحية)');
      if (allergyHits(patient, m).length) return skipped.push(m.name + ' (حساسية مسجّلة — أضِفه يدوياً إن لزم)');
      if (draft.some(l => String(l.med) === String(m.id)) || lines.some(l => String(l.med) === String(m.id))) return skipped.push(m.name + ' (موجود في المسودة)');
      const fr = FREQS.find(f => f[0] === it.freq) || FREQS[0];
      const units = Number(it.units) || 1, days = Number(it.days) || 1;
      const qty = fr[0] === 'عند اللزوم' ? Number(it.qty) || 1 : Math.max(1, Math.ceil(units * fr[1] * days));
      lines.push({ med: m.id, name: m.name, strength: m.strength, form: m.form, price: Number(m.price), units, freq: fr[0], days, qty, note: it.note || '', dispensed: 0 });
    });
    return { lines, skipped };
  },
  rxSummary: t => t.items.map(i => `${i.name} ${i.strength || ''} — ${i.units || 1} × ${i.freq}، ${i.days} يوم`).join('\n')
};
