buildLayout('patients.html', 'المرضى');
// الاستقبال/المدير يعدّلون. الطبيب يرى مرضاه فقط (من لهم موعد عنده) للعرض دون تعديل
const W = can('patients.write'), OWN = ownDoctor() != null;
if (OWN) document.querySelector('.page-title').textContent = 'مرضاي';
if (!W) $('pForm').closest('.card').hidden = true;
let editingId = null, imgData = '', onlyInc = false, BACK = '';   // BACK: صفحة العودة بعد إكمال التسجيل (من الحجوزات الأونلاين)
fillSelect($('pNat'), 'nationalities');

// ---------- منع تكرار المريض ----------
// تنبيه حيّ أثناء الكتابة (اسم/جوال/هاتف) + فحص عند الحفظ. التطابق الكامل (نفس الاسم + نفس الجوال) يمنع الحفظ؛
// أما تطابق الجوال وحده (إخوة بجوال الأب) أو الاسم القريب وحده فيُنبَّه عليه ويحتاج تأكيداً صريحاً.
let dupOk = false;   // أكّد المستخدم أنه شخص مختلف (يُصفَّر عند أي تعديل على الحقول)
function dupBox() {
  let b = $('dupBox');
  if (!b) { b = document.createElement('div'); b.id = 'dupBox'; b.className = 'dup-box'; b.hidden = true; $('msg').before(b); }
  return b;
}
function currentDups() {
  if (!$('pName').value.trim() && !$('pMobile').value.trim() && !$('pTel').value.trim()) return [];
  return findDupPatients({ name: $('pName').value, mobile: $('pMobile').value, tel: $('pTel').value }, editingId);
}
const DUP_WHY = { hard: 'نفس الاسم ونفس الجوال', phone: 'نفس رقم الجوال/الهاتف', name: 'اسم مطابق أو قريب' };
function renderDups(list) {
  const b = dupBox();
  if (!list.length) { b.hidden = true; b.innerHTML = ''; return; }
  const hard = list.some(d => d.level === 'hard');
  b.hidden = false; b.className = 'dup-box ' + (hard ? 'dup-hard' : 'dup-soft');
  b.innerHTML = `<div class="dup-head">${icon('alert', 16)} <b>${hard ? 'هذا المريض مسجّل مسبقاً' : 'قد يكون هذا المريض مسجّلاً مسبقاً'}</b></div>`
    + list.slice(0, 5).map(d => `<div class="dup-row"><span class="dup-name">${esc(d.p.name)} <small>ملف #${d.p.id}</small></span>`
      + `<span class="dup-why">${DUP_WHY[d.level]}${d.p.mobile ? ' · ' + esc(d.p.mobile) : ''}</span>`
      + `<button type="button" class="btn btn-primary btn-sm" data-dupopen="${d.p.id}">افتح ملفه</button></div>`).join('')
    + (list.length > 5 ? `<div class="dup-more">و${list.length - 5} نتائج أخرى — ضيّق البحث من خانة البحث أسفل الصفحة</div>` : '')
    + (hard ? `<div class="dup-note">لا يمكن تسجيل ملف ثانٍ بنفس الاسم والجوال. افتح الملف الموجود (أو عدّل الجوال إن كان شخصاً مختلفاً فعلاً).</div>`
      : `<label class="dup-ok"><input type="checkbox" id="dupOk"${dupOk ? ' checked' : ''}> تأكدت أنه شخص مختلف وأريد تسجيله كمريض جديد</label>`);
  b.querySelectorAll('[data-dupopen]').forEach(btn => btn.onclick = () => openFile(btn.dataset.dupopen));
  const ok = $('dupOk'); if (ok) ok.onchange = () => { dupOk = ok.checked; };
}
let dupTimer = 0;
function checkDupsSoon() { dupOk = false; clearTimeout(dupTimer); dupTimer = setTimeout(() => renderDups(currentDups()), 250); }
['pName', 'pMobile', 'pTel'].forEach(k => $(k).addEventListener('input', checkDupsSoon));
function openFile(id) {
  $('fileBody').innerHTML = patientFile(id); $('fTl').href = 'timeline.html?id=' + id; $('fTl').hidden = !can('timeline');
  hydrateIcons($('fileBody')); openModal('fileModal');
}

function resetForm() {
  dupOk = false; if ($('dupBox')) { $('dupBox').hidden = true; $('dupBox').innerHTML = ''; }
  editingId = null; imgData = '';
  ['pName', 'pBirth', 'pTel', 'pMobile', 'pAddress', 'pFriend', 'pFriendTel', 'pNote', 'pAllergies'].forEach(k => $(k).value = '');
  $('pGender').selectedIndex = 0; $('pImg').value = '';
  $('pId').value = DB.nextId('patients');
  $('pDate').value = nowText();
  $('pPreview').removeAttribute('src');
  $('formTitle').textContent = 'مريض جديد'; $('msg').textContent = '';
}

// التحقق من تعبئة الحقول (نفس منطق pvalidation في الكود الأصلي)
const REQUIRED = [['pId', 'أدخل رقم المريض'], ['pName', 'أدخل اسم المريض'], ['pBirth', 'أدخل تاريخ الميلاد'], ['pGender', 'اختر الجنس'], ['pTel', 'أدخل رقم الهاتف'], ['pMobile', 'أدخل رقم الجوال'],
  ['pAddress', 'أدخل العنوان'], ['pFriend', 'أدخل اسم أقرب شخص'], ['pFriendTel', 'أدخل هاتف أقرب شخص'], ['pNote', 'أدخل ملاحظة']];
function validate() {
  const bad = REQUIRED.find(r => !$(r[0]).value.trim());
  if (bad) return { msg: bad[1], el: $(bad[0]) };
  // الاسم يظهر في الفواتير والسندات: لا بدّ أن يكون كاملاً (الاسم + اسم الأب + العائلة على الأقل)
  if (!isFullName($('pName').value)) return { msg: 'اكتب الاسم الكامل (الاسم الأول + اسم الأب + اسم العائلة على الأقل)', el: $('pName') };
  // منع التكرار (يُطبَّق على التسجيل الجديد والتعديل)
  const dups = currentDups();
  if (dups.length) {
    renderDups(dups);
    const hard = dups.some(d => d.level === 'hard');
    if (hard) return { msg: 'هذا المريض مسجّل مسبقاً (نفس الاسم والجوال): افتح ملفه بدل إنشاء ملف جديد', el: dupBox() };
    if (!dupOk) return { msg: 'يوجد مريض مطابق أو قريب: افتح ملفه، أو أكّد أنه شخص مختلف ثم احفظ', el: dupBox() };
  }
  return null;
}

// تصغير الصورة قبل الحفظ حتى لا تمتلئ مساحة التخزين
$('pImg').onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = img.width * s; c.height = img.height * s;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      imgData = c.toDataURL('image/jpeg', 0.8);
      $('pPreview').src = imgData;
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
};

$('pForm').onsubmit = e => {
  e.preventDefault();
  if (!W) return;                      // المدير والطبيب: عرض فقط
  const err = validate();
  if (err) { $('msg').className = 'msg err'; $('msg').textContent = err.msg; markInvalid(err.el); return; }
  busyBtn(e.submitter, save);
};

function save() {
  if (!W) return;
  const rec = {
    name: nameParts($('pName').value).join(' '), birth: $('pBirth').value, address: $('pAddress').value.trim(),
    gender: $('pGender').value, nat: Number($('pNat').value) || null, tel: $('pTel').value.trim(),
    mobile: $('pMobile').value.trim(), friend: $('pFriend').value.trim(), friendTel: $('pFriendTel').value.trim(),
    date: $('pDate').value, note: $('pNote').value.trim(), allergies: $('pAllergies').value.trim(), chronic: $('pChronic').value.trim()
  };
  if (imgData) rec.img = imgData;
  let id = editingId;
  const wasInc = !!editingId && regIncomplete(DB.find('patients', editingId));   // إكمال تسجيل حجز أونلاين
  rec.regStatus = 'complete';                          // وصل الحفظ هنا = اجتاز كل الحقول الإلزامية
  if (wasInc) rec.regCompletedAt = new Date().toISOString();
  if (editingId) DB.update('patients', editingId, rec);
  else { rec.id = Number($('pId').value); rec.img = imgData; rec.source = 'reception'; DB.insert('patients', rec); id = rec.id; }
  const isNew = !editingId;
  tv.focusId(id); render(); flashRow($('rows'), id); resetForm();
  $('msg').className = 'msg ok'; $('msg').textContent = 'تم الحفظ';
  if (wasInc) toast('اكتمل تسجيل ' + rec.name + ' — حصّل رسوم الكشف ثم سجّل حضوره', 'ok', BACK ? { action: 'الحجوزات الأونلاين', ms: 9000, onAction: () => { location.href = BACK; } } : { action: 'المواعيد', ms: 8000, onAction: () => { location.href = 'appointments.html'; } });
  else toast('تم حفظ بيانات المريض', 'ok');
  // مريض جديد: تسلسل واحد — حجز موعد ثم فاتورة الكشف (مُعبّأة بالمريض وخدمة الكشف)
  if (isNew) showNext(id, rec.name);
  else if (wasInc) showFeeStep(id, rec.name);   // حجز أونلاين اكتمل تسجيله: الخطوة التالية تحصيل رسوم الكشف
}
// بعد إكمال تسجيل مريض حجز من الموقع: ادفع رسوم الكشف ثم سجّل الوصول (الطبيب يؤخذ من موعده الأونلاين)
function showFeeStep(id, name) {
  if (!can('invoices.write')) return;
  const ap = DB.get('appointments').filter(a => String(a.patient) === String(id) && apptOnline(a) && a.status === 'محجوز').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  const doc = ap ? '&doc=' + encodeURIComponent(ap.doctor) + '&appt=' + encodeURIComponent(ap.id) : '';
  $('nextHead').innerHTML = `${icon('check', 18)} اكتمل تسجيل <b>${esc(name)}</b>${ap && ap.bookingRef ? ` <small class="muted" dir="ltr">· رمز الحجز ${esc(ap.bookingRef)}</small>` : ''} — الخطوة التالية: <b>تحصيل رسوم الكشف</b>`;
  $('nextSteps').innerHTML =
    `<a class="btn btn-success" href="invoice.html?newFor=${encodeURIComponent(id)}${doc}">${icon('receipt', 16)} تحصيل رسوم الكشف</a>` +
    (BACK ? `<a class="btn btn-gray" href="${BACK}">الحجوزات الأونلاين</a>` : '') +
    `<button class="btn btn-gray" type="button" id="nextClose">لاحقاً</button>`;
  $('nextClose').onclick = () => { $('nextCard').hidden = true; };
  $('nextCard').hidden = false; $('nextCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('nextSteps').querySelector('a').focus({ preventScroll: true });
}
function showNext(id, name) {
  const canBook = can('appointments.write'), canInv = can('invoices.write');
  if (!canBook && !canInv) return;
  if (!canBook) return void setTimeout(() => { location.href = 'invoice.html?newFor=' + id; }, 450);   // لا صلاحية حجز: فاتورة الكشف مباشرة كما كان
  $('nextHead').innerHTML = `${icon('check', 18)} تم تسجيل <b>${esc(name)}</b> <small class="muted">ملف #${esc(id)}</small> — الخطوة التالية:`;
  $('nextSteps').innerHTML =
    `<a class="btn btn-primary" href="appointments.html?newFor=${encodeURIComponent(id)}">${icon('calendar', 16)} حجز موعد</a>` +
    (canInv ? `<a class="btn btn-success" href="invoice.html?newFor=${encodeURIComponent(id)}">${icon('receipt', 16)} فاتورة الكشف</a>` : '') +
    `<a class="btn btn-gray" href="apptslip.html?patient=${encodeURIComponent(id)}">${icon('printer', 16)} بطاقة المريض</a>` +
    `<button class="btn btn-gray" type="button" id="nextClose">لاحقاً</button>`;
  $('nextClose').onclick = () => { $('nextCard').hidden = true; };
  $('nextCard').hidden = false; $('nextCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('nextSteps').querySelector('a').focus({ preventScroll: true });
}

$('newBtn').onclick = resetForm;
const tv = tableView({
  table: document.querySelector('table.grid'), onChange: () => render(),
  keys: ['id', 'name', 'mobile', 'nat', 'reg', null],
  get: { id: r => Number(r.id), reg: r => Number(r.id), nat: r => nameOf('nationalities', r.nat) }
});
$('q').oninput = () => { tv.resetPage(); render(); };

let onlyShort = false;
function renderShortBar() {
  let bar = $('shortBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'shortBar'; bar.className = 'tl-scope'; $('rows').closest('.card').before(bar); }
  const n = scopedPatients().filter(p => !isFullName(p.name) && !regIncomplete(p)).length;
  bar.hidden = !n || OWN;
  if (bar.hidden) { onlyShort = false; return; }
  bar.innerHTML = icon('alert', 15) + ' <span>' + n + ' مريض اسمهم غير كامل، ويظهر هكذا في الفواتير والسندات. عدّل الاسم ليكون ثلاثياً على الأقل.</span> <button type="button" class="btn btn-gray btn-sm" id="shortBtn">' + (onlyShort ? 'عرض الكل' : 'عرض الأسماء غير الكاملة') + '</button>';
  $('shortBtn').onclick = () => { onlyShort = !onlyShort; tv.resetPage(); render(); };
}
// تسجيل ناقص: مرضى أنشأهم الحجز من الموقع ولم يكمل الاستقبال بياناتهم بعد
function renderIncBar() {
  let bar = $('incBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'incBar'; bar.className = 'tl-scope inc-bar'; $('rows').closest('.card').before(bar); }
  const n = scopedPatients().filter(regIncomplete).length;
  bar.hidden = !n || OWN;
  if (bar.hidden) { onlyInc = false; return; }
  bar.innerHTML = icon('alert', 15) + ' <span>' + n + ' مريض من الحجز الأونلاين بانتظار إكمال التسجيل، ولا يمكن تسجيل حضورهم قبل ذلك.</span> <button type="button" class="btn btn-gray btn-sm" id="incBtn">' + (onlyInc ? 'عرض الكل' : 'عرض التسجيل الناقص') + '</button>';
  $('incBtn').onclick = () => { onlyInc = !onlyInc; tv.resetPage(); render(); };
}
function render() {
  renderIncBar(); renderShortBar();
  const q = $('q').value.trim().toLowerCase();
  const all = scopedPatients().filter(p => (!onlyInc || regIncomplete(p)) && (!onlyShort || (!isFullName(p.name) && !regIncomplete(p))) && (!q || norm(p.name + ' ' + p.mobile + ' ' + p.id).includes(norm(q))));
  const rows = tv.process(all);
  $('rows').innerHTML = rows.length ? rows.map(p =>
    `<tr><td>${p.id}</td><td class="pt-name">${esc(p.name)}${regIncomplete(p) ? ' <span class="badge inc-reg" title="حجز أونلاين: التسجيل غير مكتمل">تسجيل ناقص · أونلاين</span>' : (isFullName(p.name) ? '' : ' <span class="badge warn-name" title="الاسم غير كامل — يظهر هكذا في الفواتير">اسم غير كامل</span>')}</td><td>${esc(p.mobile)}</td><td>${esc(nameOf('nationalities', p.nat))}</td><td>${esc(p.date)}</td>
     <td><button class="btn btn-primary btn-sm" data-file="${p.id}">ملف</button>
         ${can('appointments') ? `<a class="btn btn-gray btn-sm" href="apptslip.html?patient=${p.id}" title="طباعة بطاقة المريض">${icon('printer', 14)} بطاقة</a>` : ''}
         ${can('timeline') ? `<a class="btn btn-gray btn-sm" href="timeline.html?id=${p.id}">${icon('clock', 14)} الخط الزمني</a>` : ''}
         ${W ? `<button class="btn ${regIncomplete(p) ? 'btn-primary' : 'btn-warn'} btn-sm" data-edit="${p.id}">${regIncomplete(p) ? 'إكمال التسجيل' : 'تعديل'}</button><button class="btn btn-danger btn-sm" data-del="${p.id}">حذف</button>` : ''}</td></tr>`).join('')
    : emptyRow(6, 'users', q ? 'لا نتائج مطابقة' : (OWN ? 'لا يوجد مرضى لديك بعد' : 'لا يوجد مرضى بعد'),
        q ? 'جرّب اسماً أو رقم جوال آخر' : (W ? 'سجّل أول مريض من النموذج أعلاه' : ''), q || !W ? '' : 'ابدأ بتسجيل مريض', 'pName');
}

// أمر التعديل: عرض البيانات في مربعات النص
const nz = x => x == null ? '' : x;
function editPatient(id) {
  const p = DB.find('patients', id); if (!p || !W) return;
  editingId = p.id; imgData = '';
  $('pId').value = p.id; $('pName').value = nz(p.name); $('pBirth').value = nz(p.birth);
  if (p.gender) $('pGender').value = p.gender; else $('pGender').selectedIndex = 0;
  $('pNat').value = nz(p.nat); $('pTel').value = nz(p.tel);
  $('pMobile').value = nz(p.mobile); $('pAddress').value = nz(p.address); $('pFriend').value = nz(p.friend);
  $('pFriendTel').value = nz(p.friendTel); $('pDate').value = nz(p.date); $('pNote').value = nz(p.note); $('pAllergies').value = nz(p.allergies); $('pChronic').value = nz(p.chronic);
  if (p.img) $('pPreview').src = p.img; else $('pPreview').removeAttribute('src');
  $('formTitle').textContent = 'تعديل بيانات المريض'; $('msg').textContent = ''; $('msg').className = 'msg'; dupOk = false; renderDups([]);
  if (regIncomplete(p)) {
    $('formTitle').textContent = 'إكمال تسجيل مريض (حجز أونلاين)';
    $('msg').textContent = 'هذا الملف أنشأه حجز من الموقع: أكمل الحقول الناقصة ثم احفظ ليُسمح بتسجيل حضوره.';
    const first = REQUIRED.find(r => !$(r[0]).value.trim()) || (isFullName($('pName').value) ? null : ['pName']);
    if (first) setTimeout(() => $(first[0]).focus(), 350);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$('rows').onclick = e => {
  const ed = e.target.dataset.edit, del = e.target.dataset.del, fl = e.target.dataset.file;
  if (fl) { openFile(fl); return; }
  if (del && W) deleteWithUndo({ btn: e.target, table: 'patients', id: del, render, view: tv, tbody: $('rows') });
  if (ed && W) editPatient(ed);
};

$('fClose').onclick = $('fCancel').onclick = () => closeModal('fileModal');
resetForm(); render();

/* روابط من الرئيسية: ?file=رقم يفتح ملف المريض | ?new=1&name=..&mobile=.. يفتح نموذج مريض جديد معبّأ */
(function fromLink() {
  const q = new URLSearchParams(location.search);
  if (![...q.keys()].length) return;
  if (q.get('back') === 'online.html') BACK = 'online.html';   // قائمة بيضاء: لا نعيد التوجيه لأي رابط خارجي
  history.replaceState(null, '', 'patients.html');
  if (q.get('incomplete')) { onlyInc = true; render(); }
  const cmp = q.get('complete');
  if (cmp && W && scopedPatients().some(p => String(p.id) === String(cmp))) return void editPatient(cmp);
  const f = q.get('file');
  if (f && scopedPatients().some(p => String(p.id) === String(f))) return void openFile(f);
  if (q.get('new') && W) {
    resetForm();
    if (q.get('name')) $('pName').value = q.get('name');
    if (q.get('mobile')) $('pMobile').value = q.get('mobile');
    checkDupsSoon();
    setTimeout(() => { const el = q.get('name') ? $('pTel') : $('pName'); el.focus(); }, 300);
  }
})();
