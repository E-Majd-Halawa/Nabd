'use strict';
/* ==========================================================
   docs.js  –  الشهادات الطبية وتقارير الإجازة المرضية والتحويلات
   منطق مشترك (يُحمَّل بعد flow.js في: visit / docprint / timeline).
   الجدول: docs  { id, type, visit, patient, doctor, date, created, status, ...حقول النوع }
     sick     : from, days, to, dx, note           (تقرير إجازة مرضية)
     cert     : purpose, text, dx                  (شهادة طبية)
     referral : toSpec, toName, urgency, reason, summary   (تحويل طبي)
   dx = لقطة من التشخيص وقت الإصدار، وتُملأ فقط إذا اختار الطبيب إظهاره
   (الخصوصية: التشخيص لا يظهر في المستند افتراضياً).
   ========================================================== */

const DOC_ST = { ok: 'صادر', cancel: 'ملغى' };
const DOC_TYPES = {
  sick:     { label: 'إجازة مرضية', title: 'تقرير إجازة مرضية', icon: 'calendar', badge: 'orange' },
  cert:     { label: 'شهادة طبية',  title: 'شهادة طبية',        icon: 'file-text', badge: 'blue' },
  referral: { label: 'تحويل طبي',   title: 'تحويل طبي',         icon: 'send',      badge: 'green' }
};
const DOC_BADGE = { 'صادر': 'green', 'ملغى': 'red' };
const CERT_PURPOSES = ['عامة', 'لجهة العمل', 'للمدرسة / الجامعة', 'للسفر', 'لممارسة الرياضة', 'للتأمين'];
const REF_URGENCY = ['عادي', 'مستعجل'];
const SICK_MAX_DAYS = 90;

/* ---------- تواريخ (YYYY-MM-DD بالتوقيت المحلي) ---------- */
const dParse = s => new Date(s + 'T12:00:00');
const dKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const isDateKey = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(dParse(s));
function addDaysKey(s, n) { const d = dParse(s); d.setDate(d.getDate() + n); return dKey(d); }
const dayLong = s => isDateKey(s) ? dParse(s).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
const dayShort = s => isDateKey(s) ? dParse(s).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

// مدة الإجازة بالأرقام والحروف (الرقم بالعربية الفصحى: يوم واحد / يومان / ثلاثة (3) أيام / 12 يوماً)
const NUM_WORDS = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة'];
function daysWord(n) {
  n = Number(n);
  if (n === 1) return 'يوم واحد (1)';
  if (n === 2) return 'يومان (2)';
  if (n >= 3 && n <= 10) return NUM_WORDS[n] + ' (' + n + ') أيام';
  return n + ' يوماً';
}
// آخر يوم في الإجازة = البداية + المدة − 1 (البداية والنهاية محسوبتان)
const sickEnd = (from, days) => addDaysKey(from, Number(days) - 1);

/* ---------- صياغة بحسب الجنس ---------- */
const isFemale = p => !!p && p.gender === 'أنثى';
const patWord = p => isFemale(p) ? 'المريضة' : 'المريض';
const refWord = p => isFemale(p) ? 'المراجعة' : 'المراجع';

/* ---------- ملخص سطر واحد (قائمة الكشف / الخط الزمني / البحث) ---------- */
function docSummary(d) {
  if (d.type === 'sick') return daysWord(d.days) + ' — من ' + dayShort(d.from) + ' إلى ' + dayShort(d.to);
  if (d.type === 'cert') return d.purpose || 'عامة';
  if (d.type === 'referral') return 'إلى ' + (d.toSpec || '') + (d.toName ? ' — ' + d.toName : '') + (d.urgency === 'مستعجل' ? ' (مستعجل)' : '');
  return '';
}

/* ---------- التحقق من الحقول قبل الإصدار ----------
   يعيد { ok:true, data } أو { ok:false, field:'معرّف العنصر', msg:'..' } */
function docValidate(type, f, visit) {
  const bad = (field, msg) => ({ ok: false, field, msg });
  const txt = k => String(f[k] == null ? '' : f[k]).trim();
  if (type === 'sick') {
    if (!isDateKey(txt('from'))) return bad('dFrom', 'اختر تاريخ بداية الإجازة');
    if (visit && visit.date && txt('from') < addDaysKey(visit.date, -7)) return bad('dFrom', 'بداية الإجازة قبل الزيارة بأكثر من 7 أيام');
    const days = Number(txt('days'));
    if (!Number.isInteger(days) || days < 1) return bad('dDays', 'عدد الأيام يجب أن يكون رقماً صحيحاً (1 أو أكثر)');
    if (days > SICK_MAX_DAYS) return bad('dDays', 'الحد الأعلى للإجازة في المستند الواحد ' + SICK_MAX_DAYS + ' يوماً');
    return { ok: true, data: { from: txt('from'), days, to: sickEnd(txt('from'), days), note: txt('note') } };
  }
  if (type === 'cert') {
    if (!CERT_PURPOSES.includes(txt('purpose'))) return bad('cPurpose', 'اختر الغرض من الشهادة');
    const body = txt('text');
    if (body.length < 15 || body === txt('stem')) return bad('cText', 'أكمل نص الشهادة (الحالة الصحية أو الاستنتاج الطبي)');
    return { ok: true, data: { purpose: txt('purpose'), text: body } };
  }
  if (type === 'referral') {
    if (!txt('toSpec')) return bad('rSpec', 'أدخل التخصص أو الجهة المحوَّل إليها');
    if (txt('reason').length < 5) return bad('rReason', 'اكتب سبب التحويل');
    return { ok: true, data: { toSpec: txt('toSpec'), toName: txt('toName'), urgency: REF_URGENCY.includes(txt('urgency')) ? txt('urgency') : 'عادي', reason: txt('reason'), summary: txt('summary') } };
  }
  return bad('', 'نوع مستند غير معروف');
}

/* ---------- نص المستند للطباعة (HTML آمن) ---------- */
const nl = s => esc(s).replace(/\n/g, '<br>');
function docBody(d, p, visit) {
  const who = `<b>${esc(p.name || ('#' + p.id))}</b>`;
  const seen = visit && visit.date ? dayLong(visit.date) : dayShort(d.date);
  if (d.type === 'sick') {
    const back = addDaysKey(d.to, 1);
    return `<p class="dc-p">يشهد الطبيب الموقّع أدناه بأن ${patWord(p)} ${who} قد راجع${isFemale(p) ? 'ت' : ''} العيادة بتاريخ <b>${esc(seen)}</b>، وبعد الفحص السريري تبيّن أنّ حالته${isFemale(p) ? 'ا' : ''} الصحية تستدعي <b>إجازة مرضية</b> مدتها <b>${esc(daysWord(d.days))}</b>.</p>
      <div class="dc-grid">
        <div><span>مدة الإجازة</span><b>${esc(daysWord(d.days))}</b></div>
        <div><span>من تاريخ</span><b>${esc(dayLong(d.from))}</b></div>
        <div><span>إلى تاريخ (شاملاً)</span><b>${esc(dayLong(d.to))}</b></div>
        <div><span>استئناف الدوام</span><b>${esc(dayLong(back))}</b></div>
      </div>
      ${d.dx ? `<p class="dc-p"><span class="dc-k">التشخيص:</span> ${nl(d.dx)}</p>` : ''}
      ${d.note ? `<p class="dc-p"><span class="dc-k">ملاحظات الطبيب:</span> ${nl(d.note)}</p>` : ''}
      <p class="dc-p">أُعطي هذا التقرير بناءً على طلب ${refWord(p)} لتقديمه إلى من يهمّه الأمر.</p>`;
  }
  if (d.type === 'cert') {
    return `<div class="dc-grid one"><div><span>الغرض من الشهادة</span><b>${esc(d.purpose)}</b></div></div>
      <p class="dc-p">${nl(d.text)}</p>
      ${d.dx ? `<p class="dc-p"><span class="dc-k">التشخيص:</span> ${nl(d.dx)}</p>` : ''}
      <p class="dc-p">أُعطيت هذه الشهادة بناءً على طلب ${refWord(p)} لتقديمها إلى من يهمّه الأمر.</p>`;
  }
  if (d.type === 'referral') {
    return `<div class="dc-grid">
        <div><span>المحوَّل إلى (التخصص / الجهة)</span><b>${esc(d.toSpec)}</b></div>
        ${d.toName ? `<div><span>الطبيب / المنشأة</span><b>${esc(d.toName)}</b></div>` : ''}
        <div><span>الأولوية</span><span class="sh-chip ${d.urgency === 'مستعجل' ? 'bad' : 'ok'}">${esc(d.urgency)}</span></div>
      </div>
      <p class="dc-p">الزميل الكريم، نرجو التكرّم بتقييم ${patWord(p)} ${who} واتخاذ ما يلزم.</p>
      <h4 class="dc-h">سبب التحويل</h4><p class="dc-p">${nl(d.reason)}</p>
      ${d.summary ? `<h4 class="dc-h">الملخص السريري</h4><p class="dc-p">${nl(d.summary)}</p>` : ''}
      <p class="dc-p">شاكرين تعاونكم. نرجو إفادتنا بتقريركم عند الحاجة.</p>`;
  }
  return '';
}
