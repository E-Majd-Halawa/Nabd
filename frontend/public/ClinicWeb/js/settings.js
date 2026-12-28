buildLayout("settings.html", "الإعدادات");
/* الإعدادات: هوية العيادة الداخلية (الاسم والشعار) لشاشات النظام فقط.
   ملاحظة (توحيد المصدر): شعار الصفحة العامة وساعات العرض/الحجز تُدار من إدارة الصفحة الرئيسية
   (ClinicSetting) وليست من هذه الإعدادات المحلية. */
const DEF_NAME = "نظام العيادات الطبية الإلكترونية",
  MAX_NAME = 60;
let draft = getBrand(); // المسودة قبل الحفظ

$("content").innerHTML = `
  <form class="card set-card" id="setForm" autocomplete="off">
    <h3>هوية العيادة وبيانات التواصل</h3>
    <div class="set-grid">
      <div>
        <div class="form-group">
          <label for="bName">اسم العيادة</label>
          <input class="form-control" id="bName" maxlength="${MAX_NAME}" placeholder="${DEF_NAME}">
          <small class="muted">يظهر في الشريط العلوي وصفحة الدخول وترويسة المطبوعات. اتركه فارغاً لاستخدام الاسم الافتراضي.</small>
        </div>
        <div class="form-group">
          <label for="bFile">الشعار (الشاشات الداخلية)</label>
          <div class="set-logo-row">
            <span class="set-logo" id="bLogo"></span>
            <div class="set-logo-acts">
              <label class="btn btn-gray btn-sm" for="bFile">${icon("plus", 14)} رفع شعار</label>
              <input type="file" id="bFile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>
              <button type="button" class="btn btn-gray btn-sm" id="bClear">إزالة الشعار</button>
              <small class="muted">يظهر في شريط النظام والدخول والطباعة والطابور. شعار الصفحة العامة يُدار من إدارة الصفحة الرئيسية ولا يتغيّر من هنا.</small>
            </div>
          </div>
        </div>
        <div class="form-group">
          <label for="bOpen">ساعات الدوام (الشاشات الداخلية فقط)</label>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <span>من</span><input class="form-control" id="bOpen" type="number" min="0" max="23" step="1" style="width:90px">
            <span>إلى</span><input class="form-control" id="bClose" aria-label="ساعة الإغلاق" type="number" min="1" max="24" step="1" style="width:90px">
            <small class="muted">بنظام 24 ساعة. لم تعد تحكم فتحات الحجز ولا تظهر في الصفحة العامة — تُدار من إدارة الصفحة الرئيسية.</small>
          </div>
        </div>
        <div class="form-group">
          <label for="bHours">نص ساعات الدوام (اختياري)</label>
          <input class="form-control" id="bHours" maxlength="120" placeholder="السبت – الخميس: 9 ص – 5 م">
          <input class="form-control" id="bHoursEn" aria-label="نص ساعات الدوام بالإنجليزية" maxlength="120" dir="ltr" style="margin-top:6px;text-align:start" placeholder="Sat – Thu: 9am – 5pm (English, optional)">
          <small class="muted">إن تُرك فارغاً يُولَّد النص تلقائياً من «من/إلى». الجمعة مغلقة دائماً.</small>
        </div>
        <div class="form-group">
          <label for="bPhone">هاتف العيادة</label>
          <input class="form-control" id="bPhone" maxlength="40" inputmode="tel" dir="ltr" style="text-align:start" placeholder="+970 59 000 0000">
          <small class="muted">يظهران أسفل صفحة الدخول وأسفل صفحات النظام (اختياري).</small>
        </div>
        <div class="msg err" id="bMsg" role="alert"></div>
        <div class="actions">
          <button class="btn btn-success" type="submit">حفظ</button>
          <button class="btn btn-gray" type="button" id="bReset">استعادة الافتراضي</button>
        </div>
      </div>
      <div class="set-prev" aria-label="معاينة">
        <div class="set-prev-t">معاينة</div>
        <div class="pv-bar"><span class="logo" id="pvLogo"></span><span id="pvName"></span></div>
        <div class="pv-login"><span class="pv-lg" id="pvLg"></span><b id="pvName2"></b><small>تسجيل الدخول</small></div>
      </div>
    </div>
  </form>`;

const nameEl = $("bName");
nameEl.value = draft.name;
$("bHours").value = draft.hours;
$("bHoursEn").value = draft.hoursEn;
$("bOpen").value = draft.open;
$("bClose").value = draft.close;
$("bPhone").value = draft.phone;
function paint() {
  const logoSrc = safeImgSrc(draft.logo);
  const logo = logoSrc ? `<img class="brand-img" src="${escapeHtml(logoSrc)}" alt="">` : icon("heart-pulse", 26);
  $("bLogo").innerHTML = logo;
  $("pvLogo").innerHTML = draft.logo ? logo : icon("heart-pulse", 18);
  $("pvLg").innerHTML = logo;
  const n = nameEl.value.trim();
  $("pvName").textContent = n || DEF_NAME;
  $("pvName2").textContent = n || "نظام العيادات";
  $("bClear").hidden = !draft.logo;
}
nameEl.addEventListener("input", paint);
paint();

// تصغير الصورة إلى 192px كحد أقصى (يبقي الشفافية) كي لا يمتلئ التخزين المحلي
function shrink(file) {
  return new Promise((res, rej) => {
    if (file.size > 3 * 1024 * 1024) return rej("حجم الصورة كبير (الحد الأقصى 3 ميغابايت)");
    const fr = new FileReader();
    fr.onerror = () => rej("تعذّرت قراءة الصورة");
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => rej("الملف ليس صورة صالحة");
      img.onload = () => {
        const k = Math.min(1, 192 / Math.max(img.width, img.height, 1)),
          c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL("image/png"));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
$("bFile").onchange = async (e) => {
  const f = e.target.files[0];
  $("bMsg").textContent = "";
  if (!f) return;
  try {
    draft.logo = await shrink(f);
    paint();
  } catch (err) {
    $("bMsg").textContent = t(String(err));
  }
  e.target.value = "";
};
$("bClear").onclick = () => { draft.logo = ""; paint(); };
$("bReset").onclick = () => { draft = { name: "", logo: "", phone: "", hours: "" }; nameEl.value = ""; $("bHours").value = ""; $("bHoursEn").value = ""; $("bOpen").value = WORK_DEF.open; $("bClose").value = WORK_DEF.close; $("bPhone").value = ""; paint(); };
$("setForm").onsubmit = (e) => {
  e.preventDefault();
  const op = Number($("bOpen").value), cl = Number($("bClose").value);
  if (!Number.isInteger(op) || !Number.isInteger(cl) || op < 0 || cl > 24 || op >= cl) return ($("bMsg").textContent = "ساعات الدوام غير صحيحة: «من» يجب أن تكون أصغر من «إلى» (0–24)");
  try {
    setBrand({ name: nameEl.value, logo: draft.logo, phone: $("bPhone").value, hours: $("bHours").value, hoursEn: $("bHoursEn").value, open: op, close: cl });
  } catch (err) {
    return ($("bMsg").textContent = t("تعذّر الحفظ: مساحة التخزين ممتلئة"));
  }
  toast("تم حفظ هوية العيادة", "ok");
  setTimeout(() => location.reload(), 600); // لتحديث الشريط العلوي والقائمة
};
$("content").insertAdjacentHTML("beforeend", `
  <section class="card set-card" style="margin-top:14px">
    <h3>تذكرة الدور</h3>
    <label class="chk" style="display:flex;gap:8px;align-items:center">
      <input type="checkbox" id="tkAuto"> <span>طباعة تذكرة دور (الرقم + الطبيب) تلقائياً عند تسجيل حضور المريض</span>
    </label>
    <small class="muted">تظهر نافذة الطباعة عند «حضر / وصل» من حساب الاستقبال فقط. اختر الطابعة الحرارية كطابعة افتراضية وفعّل «الطباعة الصامتة» في المتصفح لتخرج الورقة دون نافذة.</small>
  </section>`);
$("tkAuto").checked = queueTicketAuto();
$("tkAuto").onchange = (e) => {
  try { localStorage.setItem("clinic_queue_ticket", e.target.checked ? "1" : "0"); } catch (err) {}
  toast(e.target.checked ? "فُعّلت طباعة تذكرة الدور" : "أُوقفت طباعة تذكرة الدور", "ok");
};
hydrateIcons();
