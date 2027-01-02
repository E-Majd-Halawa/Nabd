"use strict";
/* ==========================================================
   home-admin.js — إدارة الصفحة الرئيسية (المدير فقط)
   يجلب الإعدادات من الخادم (NabdAPI) ويحفظ كل قسم عبر الـ API.
   - المفتاح السري للذكاء الاصطناعي كتابة فقط: لا يُعرض أبداً.
   - الخريطة إحداثيات فقط (لا iframe ولا HTML).
   - الصور: PNG/JPG/WebP فقط وبحد أقصى 512 كيلوبايت.
   ========================================================== */
buildLayout("home-admin.html", "إدارة الصفحة الرئيسية");

(function () {
  const content = $("content");
  const IMG_LIMIT = 512 * 1024;
  const MAX_PHOTOS = 6;
  const ALLOWED_TYPES = { "image/png": true, "image/jpeg": true, "image/webp": true };

  const ERROR_TEXT = {
    invalid_contact: "بيانات التواصل غير صالحة",
    whatsapp_mismatch: "رقم واتساب يجب أن يطابق هاتف العيادة",
    invalid_hours: "ساعات العمل غير صالحة: تأكد أن «من» أصغر من «إلى» (0–24)",
    invalid_map: "إحداثيات الخريطة غير صالحة",
    invalid_logo: "الصورة غير صالحة (PNG/JPG/WebP، حتى 512 كيلوبايت)",
    invalid_certificate: "بيانات الشهادة غير صالحة (تحقق من العنوان والصورة)",
    certificate_not_found: "الشهادة غير موجودة، أُعيد تحميل القائمة",
    invalid_section: "بيانات القسم أو صوره غير صالحة (PNG/JPG/WebP، حتى 512 كيلوبايت للصورة)",
    invalid_ai_config: "إعدادات الذكاء الاصطناعي غير صالحة",
    invalid_ai_base_url: "رابط واجهة الذكاء الاصطناعي غير صالح (يجب https ولا يشير إلى شبكة خاصة)",
    ai_not_configured: "يجب ضبط رابط الواجهة ومفتاح API قبل التفعيل",
    validation_failed: "بيانات غير صالحة: تحقق من الحقول",
    payload_too_large: "حجم الطلب كبير جداً",
    rate_limited: "تم تجاوز الحد المسموح من الطلبات، حاول بعد قليل",
    internal_error: "حدث خطأ في الخادم",
  };

  let S = null;
  let certs = [];
  let certsLoaded = false;
  let certsError = "";
  let logoDraft = "";
  let heroDraft = "";
  let discoverPhotos = [];
  let techPhotos = [];
  let certEditingId = null;
  let certCurrent = null;
  let certImage = undefined; // undefined = بلا تغيير، null = إزالة، string = صورة جديدة

  const T = (s) => (typeof t === "function" ? t(String(s == null ? "" : s)) : String(s == null ? "" : s));
  const digits = (s) => String(s == null ? "" : s).replace(/\D/g, "");

  function decHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&");
  }

  function api(method, path, body) {
    return new Promise((resolve) => {
      setTimeout(() => {
        try {
          if (typeof NabdAPI === "undefined" || !NabdAPI.isServer || !NabdAPI.isServer()) {
            resolve({ status: 0, data: null });
            return;
          }
          resolve(NabdAPI.request(method, path, body));
        } catch (e) {
          resolve({ status: 0, data: null, error: e });
        }
      }, 30);
    });
  }

  function errText(r) {
    if (!r) return "تعذّر الحفظ، حاول مرة أخرى";
    if (r.status === 0) return "تعذّر الاتصال بالخادم";
    if (r.status === 401) return "انتهت الجلسة، أعد تسجيل الدخول";
    if (r.status === 403) return "ليس لديك صلاحية لهذا الإجراء";
    const code = r.data && r.data.code;
    if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
    if (r.status === 400) return "بيانات غير صالحة: تحقق من الحقول";
    if (r.status === 404) return "السجل غير موجود";
    if (r.status === 409) return "تعارض في البيانات، أعد المحاولة";
    if (r.status === 413) return "حجم الطلب كبير جداً";
    if (r.status === 429) return "تم تجاوز الحد المسموح من الطلبات، حاول بعد قليل";
    if (r.status >= 500) return "حدث خطأ في الخادم";
    return "تعذّر الحفظ، حاول مرة أخرى";
  }

  function showMsg(el, text, ok) {
    if (!el) return;
    el.className = "msg" + (ok === true ? " ok" : ok === false ? " err" : "");
    el.textContent = text ? T(text) : "";
  }

  function clearInvalid(root) {
    if (!root) return;
    root.querySelectorAll(".invalid").forEach((el) => {
      el.classList.remove("invalid");
      el.removeAttribute("aria-invalid");
    });
  }

  function setInvalid(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add("invalid");
    el.setAttribute("aria-invalid", "true");
  }

  function readImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error("لم يتم اختيار صورة"));
      if (!ALLOWED_TYPES[file.type]) return reject(new Error("نوع الصورة غير مسموح (PNG أو JPG أو WebP فقط)"));
      if (file.size > IMG_LIMIT) return reject(new Error("حجم الصورة أكبر من 512 كيلوبايت"));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error("تعذّرت قراءة الصورة"));
      fr.onload = () => {
        const value = String(fr.result || "");
        if (!/^data:image\/(png|jpeg|webp);base64,/.test(value)) {
          reject(new Error("ملف الصورة غير صالح"));
          return;
        }
        resolve(value);
      };
      fr.readAsDataURL(file);
    });
  }

  function validSocialUrl(v) {
    if (!v || v.length > 300 || /[\u0000-\u001f\u007f\s]/.test(v)) return false;
    try {
      const u = new URL(v);
      return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- الصفحة والحالة ---------------- */

  function fatal(msg) {
    content.innerHTML = `<div class="card ha-page"><div class="ha-fatal">
      ${icon("alert", 30)}
      <div class="es-title">${esc(T("تعذّر تحميل الإعدادات"))}</div>
      <p class="muted">${esc(T(msg))}</p>
      <button type="button" class="btn btn-primary" id="haRetry">${icon("undo", 15)} ${esc(T("إعادة المحاولة"))}</button>
    </div></div>`;
    const btn = $("haRetry");
    if (btn) btn.onclick = boot;
  }

  function boot() {
    content.innerHTML = `<div class="card ha-page"><div class="ha-loading"><span class="ha-spin"></span><span>${esc(T("جارٍ تحميل الإعدادات..."))}</span></div></div>`;
    if (typeof NabdAPI === "undefined" || typeof NabdAPI.isServer !== "function") {
      fatal("هذه الصفحة تتطلب الاتصال بالخادم");
      return;
    }
    setTimeout(async () => {
      if (!NabdAPI.isServer()) {
        fatal("هذه الصفحة تتطلب الاتصال بالخادم");
        return;
      }
      const r = await api("GET", "/api/admin/settings");
      if (r.status === 401) return; // NabdAPI يحوّل إلى صفحة الدخول
      if (r.status !== 200 || !r.data) {
        fatal(errText(r));
        return;
      }
      S = r.data;
      syncFromState();
      renderPage();
      fillForms();
      bindForms();
      loadCerts();
    }, 30);
  }

  function syncFromState() {
    S = S || {};
    logoDraft = S.logo || "";
    heroDraft = S.heroImage || "";
    discoverPhotos = Array.isArray(S.discoverPhotos) ? S.discoverPhotos.slice() : [];
    techPhotos = Array.isArray(S.techPhotos) ? S.techPhotos.slice() : [];
  }

  function sectionFormHtml(prefix, ic, heading, hint) {
    return `<form class="card ha-card" id="${prefix}Form" novalidate>
      <h3>${icon(ic)} ${heading}</h3>
      <p class="ha-hint">${hint}</p>
      <div class="ha-row">
        <div class="form-group">
          <label for="${prefix}TitleAr">عنوان القسم (عربي)</label>
          <input class="form-control" id="${prefix}TitleAr" maxlength="120" autocomplete="off" dir="auto" placeholder="عنوان يظهر في الرئيسية">
        </div>
        <div class="form-group">
          <label for="${prefix}TitleEn">عنوان القسم (إنجليزي)</label>
          <input class="form-control ha-ltr" id="${prefix}TitleEn" maxlength="120" autocomplete="off" dir="ltr" placeholder="Title shown on the home page">
        </div>
      </div>
      <div class="ha-row">
        <div class="form-group">
          <label for="${prefix}TextAr">نص القسم (عربي)</label>
          <textarea class="form-control" id="${prefix}TextAr" rows="4" maxlength="4000" dir="auto"></textarea>
        </div>
        <div class="form-group">
          <label for="${prefix}TextEn">نص القسم (إنجليزي)</label>
          <textarea class="form-control ha-ltr" id="${prefix}TextEn" rows="4" maxlength="4000" dir="ltr"></textarea>
        </div>
      </div>
      <div class="form-group">
        <label for="${prefix}File">صور القسم <span class="muted" id="${prefix}Count"></span></label>
        <div class="ha-photos" id="${prefix}Photos"></div>
        <div class="ha-photo-add">
          <label class="btn btn-gray btn-sm" for="${prefix}File">${icon("plus", 14)} رفع صور</label>
          <input type="file" id="${prefix}File" accept="image/png,image/jpeg,image/webp" multiple hidden aria-label="رفع صور القسم">
          <small class="muted">حتى 6 صور، كل صورة PNG/JPG/WebP بحد أقصى 512 كيلوبايت.</small>
        </div>
      </div>
      <div class="msg" id="${prefix}Msg" role="alert" aria-live="polite"></div>
      <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ القسم</button></div>
    </form>`;
  }

  function renderPage() {
    content.innerHTML = `<div class="ha-page">
      <div class="ha-grid">
        <div class="card ha-card ha-span">
          <h3>${icon("home")} إدارة الصفحة الرئيسية</h3>
          <p class="ha-hint" style="margin-bottom:0">عدّل بيانات التواصل والعنوان وساعات الدوام والشعار والأقسام التي تظهر في الموقع العام. الأقسام الفارغة لا تظهر للزوار.</p>
        </div>

        <form class="card ha-card ha-span" id="haContact" novalidate>
          <h3>${icon("phone")} بيانات التواصل والروابط الاجتماعية</h3>
          <p class="ha-hint">كل الحقول اختيارية، وتُخفى تلقائياً في الموقع إذا تُركت فارغة.</p>
          <div class="ha-row ha-row-3">
            <div class="form-group">
              <label for="haPhone">هاتف العيادة</label>
              <input class="form-control ha-ltr" id="haPhone" type="tel" inputmode="tel" maxlength="32" autocomplete="off" placeholder="+970 59 000 0000" dir="ltr">
              <small class="muted">يُستخدم أيضاً لزر الطوارئ وواتساب في الموقع.</small>
            </div>
            <div class="form-group">
              <label for="haEmail">البريد الإلكتروني</label>
              <input class="form-control ha-ltr" id="haEmail" type="email" inputmode="email" maxlength="120" autocomplete="off" placeholder="clinic@example.com" dir="ltr">
            </div>
            <div class="form-group">
              <label for="haWhatsapp">رقم واتساب (اختياري)</label>
              <input class="form-control ha-ltr" id="haWhatsapp" type="tel" inputmode="tel" maxlength="32" autocomplete="off" placeholder="+970 59 000 0000" dir="ltr">
              <small class="muted">إن تركته فارغاً يُستخدم هاتف العيادة تلقائياً. وإذا أدخلته يجب أن يطابق رقم الهاتف.</small>
            </div>
          </div>
          <div class="ha-sub">
            <div class="ha-sub-title">روابط التواصل الاجتماعي (اختيارية)</div>
            <div class="ha-row ha-row-3">
              <div class="form-group">
                <label for="haFacebook">فيسبوك</label>
                <input class="form-control ha-ltr" id="haFacebook" maxlength="300" autocomplete="off" dir="ltr" placeholder="https://facebook.com/clinic">
              </div>
              <div class="form-group">
                <label for="haInstagram">إنستغرام</label>
                <input class="form-control ha-ltr" id="haInstagram" maxlength="300" autocomplete="off" dir="ltr" placeholder="https://instagram.com/clinic">
              </div>
              <div class="form-group">
                <label for="haTwitter">إكس (تويتر)</label>
                <input class="form-control ha-ltr" id="haTwitter" maxlength="300" autocomplete="off" dir="ltr" placeholder="https://x.com/clinic">
              </div>
              <div class="form-group">
                <label for="haTiktok">تيك توك</label>
                <input class="form-control ha-ltr" id="haTiktok" maxlength="300" autocomplete="off" dir="ltr" placeholder="https://tiktok.com/@clinic">
              </div>
              <div class="form-group">
                <label for="haYoutube">يوتيوب</label>
                <input class="form-control ha-ltr" id="haYoutube" maxlength="300" autocomplete="off" dir="ltr" placeholder="https://youtube.com/@clinic">
              </div>
            </div>
            <small class="muted">روابط كاملة تبدأ بـ https:// أو http://.</small>
          </div>
          <div class="msg" id="haContactMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ التواصل</button></div>
        </form>

        <form class="card ha-card" id="haAddress" novalidate>
          <h3>${icon("building")} العنوان</h3>
          <p class="ha-hint">العنوان الذي يظهر في الموقع العام. اتركه فارغاً إذا لم ترغب بعرضه.</p>
          <div class="form-group">
            <label for="haAddressAr">العنوان (عربي)</label>
            <input class="form-control" id="haAddressAr" maxlength="500" autocomplete="off" dir="auto" placeholder="مثال: غزة، شارع الجلاء، بجوار برج الشفاء">
          </div>
          <div class="form-group">
            <label for="haAddressEn">العنوان (إنجليزي)</label>
            <input class="form-control ha-ltr" id="haAddressEn" maxlength="500" autocomplete="off" dir="ltr" placeholder="e.g. Gaza, Al-Jalaa St, next to Al-Shifa Tower">
          </div>
          <div class="msg" id="haAddressMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ العنوان</button></div>
        </form>

        <form class="card ha-card" id="haHours" novalidate>
          <h3>${icon("clock")} ساعات الدوام والطوارئ</h3>
          <p class="ha-hint">الجمعة مغلقة دائماً. «من» و«إلى» بنظام 24 ساعة وتُستخدم لحساب فتحات الحجز.</p>
          <div class="ha-row">
            <div class="form-group">
              <label for="haOpenHr">من الساعة</label>
              <input class="form-control ha-ltr" id="haOpenHr" type="number" min="0" max="23" step="1" inputmode="numeric" dir="ltr">
            </div>
            <div class="form-group">
              <label for="haCloseHr">إلى الساعة</label>
              <input class="form-control ha-ltr" id="haCloseHr" type="number" min="1" max="24" step="1" inputmode="numeric" dir="ltr">
            </div>
          </div>
          <div class="form-group">
            <label for="haHoursAr">نص ساعات الدوام (عربي)</label>
            <input class="form-control" id="haHoursAr" maxlength="64" autocomplete="off" dir="auto" placeholder="السبت – الخميس: 9 ص – 5 م">
          </div>
          <div class="form-group">
            <label for="haHoursEn">نص ساعات الدوام (إنجليزي)</label>
            <input class="form-control ha-ltr" id="haHoursEn" maxlength="64" autocomplete="off" dir="ltr" placeholder="Sat – Thu: 9am – 5pm">
          </div>
          <div class="ha-row">
            <div class="form-group">
              <label for="haEmergAr">ساعات الطوارئ (عربي، اختياري)</label>
              <input class="form-control" id="haEmergAr" maxlength="64" autocomplete="off" dir="auto" placeholder="مثال: الطوارئ 24 ساعة">
            </div>
            <div class="form-group">
              <label for="haEmergEn">ساعات الطوارئ (إنجليزي، اختياري)</label>
              <input class="form-control ha-ltr" id="haEmergEn" maxlength="64" autocomplete="off" dir="ltr" placeholder="e.g. Emergency 24 hours">
            </div>
          </div>
          <div class="msg" id="haHoursMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ الساعات</button></div>
        </form>

        <form class="card ha-card" id="haMap" novalidate>
          <h3>${icon("globe")} موقع العيادة على الخريطة</h3>
          <p class="ha-hint">أدخل إحداثيات المكان في غزة (خط العرض وخط الطول). لا يُقبل أي كود مضمن؛ الموقع يُبنى من الإحداثيات فقط.</p>
          <div class="ha-row">
            <div class="form-group">
              <label for="haLat">خط العرض (Latitude)</label>
              <input class="form-control ha-ltr" id="haLat" type="number" step="any" inputmode="decimal" dir="ltr" placeholder="31.5016">
            </div>
            <div class="form-group">
              <label for="haLng">خط الطول (Longitude)</label>
              <input class="form-control ha-ltr" id="haLng" type="number" step="any" inputmode="decimal" dir="ltr" placeholder="34.4667">
            </div>
          </div>
          <div class="ha-map-prev">
            <a class="btn btn-gray btn-sm" id="haMapLink" target="_blank" rel="noopener noreferrer" hidden>${icon("globe", 14)} فتح الموقع في خرائط Google</a>
            <small class="muted" id="haMapHint">أدخل الإحداثيات لعرض رابط المعاينة</small>
          </div>
          <div class="msg" id="haMapMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ الموقع</button></div>
        </form>

        <form class="card ha-card" id="haLogoForm" novalidate>
          <h3>${icon("star")} شعار العيادة</h3>
          <p class="ha-hint">PNG أو JPG أو WebP، بحد أقصى 512 كيلوبايت. يظهر في الشريط العلوي وصفحة الدخول.</p>
          <div class="set-logo-row">
            <span class="set-logo" id="haLogoPrev" aria-hidden="true"></span>
            <div class="set-logo-acts">
              <label class="btn btn-gray btn-sm" for="haLogoFile">${icon("plus", 14)} رفع شعار</label>
              <input type="file" id="haLogoFile" accept="image/png,image/jpeg,image/webp" hidden aria-label="اختيار ملف الشعار">
              <button type="button" class="btn btn-gray btn-sm" id="haLogoClear">${icon("trash", 14)} إزالة الشعار</button>
              <small class="muted">استخدم صورة مربعة بخلفية شفافة إن أمكن.</small>
            </div>
          </div>
          <div class="msg" id="haLogoMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ الشعار</button></div>
        </form>

        <form class="card ha-card" id="haHeroForm" novalidate>
          <h3>${icon("home")} صورة الواجهة الرئيسية</h3>
          <p class="ha-hint">PNG أو JPG أو WebP، بحد أقصى 512 كيلوبايت. تظهر بجانب نص الواجهة الرئيسية؛ اتركها فارغة لعرض النص فقط بعرض كامل.</p>
          <div class="set-logo-row">
            <span class="set-logo" id="haHeroPrev" aria-hidden="true"></span>
            <div class="set-logo-acts">
              <label class="btn btn-gray btn-sm" for="haHeroFile">${icon("plus", 14)} رفع صورة</label>
              <input type="file" id="haHeroFile" accept="image/png,image/jpeg,image/webp" hidden aria-label="اختيار صورة الواجهة الرئيسية">
              <button type="button" class="btn btn-gray btn-sm" id="haHeroClear">${icon("trash", 14)} إزالة الصورة</button>
              <small class="muted">استخدم صورة عمودية أو مربعة عالية الجودة.</small>
            </div>
          </div>
          <div class="msg" id="haHeroMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ صورة الواجهة</button></div>
        </form>

        ${sectionFormHtml("haDiscover", "search", "تعرّف على مكانك قبل ما توصل", "القسم يظهر في الرئيسية فقط عند وجود عنوان أو نص أو صور.")}

        ${sectionFormHtml("haTech", "wrench", "أحدث الأجهزة والتقنيات", "القسم يظهر في الرئيسية فقط عند وجود عنوان أو نص أو صور.")}

        <form class="card ha-card ha-span" id="haAbout" novalidate>
          <h3>${icon("info")} من نحن</h3>
          <p class="ha-hint">نص تعريفي بالعيادة يظهر في الموقع العام.</p>
          <div class="ha-row">
            <div class="form-group">
              <label for="haAboutAr">النص (عربي)</label>
              <textarea class="form-control" id="haAboutAr" rows="5" maxlength="4000" dir="auto"></textarea>
            </div>
            <div class="form-group">
              <label for="haAboutEn">النص (إنجليزي)</label>
              <textarea class="form-control ha-ltr" id="haAboutEn" rows="5" maxlength="4000" dir="ltr"></textarea>
            </div>
          </div>
          <div class="msg" id="haAboutMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ من نحن</button></div>
        </form>

        <section class="card ha-card ha-span" id="haCertCard">
          <h3>${icon("graduation")} الشهادات والاعتمادات</h3>
          <p class="ha-hint">تظهر في الموقع عند وجود شهادات، ويُخفى القسم إذا كان فارغاً.</p>
          <div class="ha-toolbar">
            <button type="button" class="btn btn-primary btn-sm" id="haCertNew">${icon("plus", 14)} إضافة شهادة</button>
            <button type="button" class="btn btn-danger btn-sm" id="haCertDemoBtn">${icon("trash", 14)} حذف الشهادات التجريبية</button>
          </div>
          <div id="haCertList" class="ha-cert-list" aria-live="polite"></div>
          <form id="haCertForm" class="ha-sub" novalidate>
            <div class="ha-sub-title" id="haCertFormTitle">إضافة شهادة</div>
            <div class="ha-row">
              <div class="form-group">
                <label for="haCertTitle">عنوان الشهادة</label>
                <input class="form-control" id="haCertTitle" maxlength="120" autocomplete="off" dir="auto" placeholder="مثال: شهادة اعتماد الجودة">
              </div>
              <div class="form-group">
                <label for="haCertIssuer">الجهة المانحة (اختياري)</label>
                <input class="form-control" id="haCertIssuer" maxlength="120" autocomplete="off" dir="auto" placeholder="مثال: وزارة الصحة">
              </div>
            </div>
            <div class="form-group">
              <label for="haCertFile">صورة الشهادة (اختيارية)</label>
              <div class="ha-img-row">
                <span class="ha-cert-img" id="haCertImgPrev"></span>
                <div class="ha-img-acts">
                  <label class="btn btn-gray btn-sm" for="haCertFile">${icon("plus", 14)} رفع صورة</label>
                  <input type="file" id="haCertFile" accept="image/png,image/jpeg,image/webp" hidden aria-label="اختيار صورة الشهادة">
                  <button type="button" class="btn btn-gray btn-sm" id="haCertImgClear">${icon("trash", 14)} إزالة الصورة</button>
                  <small class="muted">PNG أو JPG أو WebP، بحد أقصى 512 كيلوبايت.</small>
                </div>
              </div>
            </div>
            <div class="msg" id="haCertMsg" role="alert" aria-live="polite"></div>
            <div class="actions">
              <button class="btn btn-success" type="submit" id="haCertSubmit">${icon("check")} حفظ الشهادة</button>
              <button class="btn btn-gray" type="button" id="haCertCancel" hidden>إلغاء التعديل</button>
            </div>
          </form>
        </section>

        <form class="card ha-card ha-span" id="haAiForm" novalidate>
          <h3>${icon("shield")} اتصال الذكاء الاصطناعي (المساعد)</h3>
          <p class="ha-hint">اربط واجهة ذكاء اصطناعي خارجية. يُحفظ المفتاح مشفراً على الخادم ولا يُعاد إرساله إلى المتصفح أبداً.</p>
          <label class="ha-check" for="haAiEnabled"><input type="checkbox" id="haAiEnabled"><span>تفعيل المساعد الذكي</span></label>
          <div class="ha-row" style="margin-top:12px">
            <div class="form-group">
              <label for="haAiBaseUrl">رابط الواجهة (Base URL)</label>
              <input class="form-control ha-ltr" id="haAiBaseUrl" maxlength="255" autocomplete="off" dir="ltr" placeholder="https://api.openai.com/v1">
              <small class="muted">يجب أن يبدأ بـ https:// وألا يشير إلى شبكة خاصة.</small>
            </div>
            <div class="form-group">
              <label for="haAiModel">اسم النموذج</label>
              <input class="form-control ha-ltr" id="haAiModel" maxlength="120" autocomplete="off" dir="ltr" placeholder="gpt-4o-mini">
            </div>
          </div>
          <div class="ha-row">
            <div class="form-group">
              <label for="haAiKey">مفتاح API <span class="badge gray ha-key-badge" id="haAiKeyState"></span></label>
              <input class="form-control ha-ltr" id="haAiKey" type="password" maxlength="512" autocomplete="new-password" dir="ltr">
              <small class="muted">اتركه فارغاً للإبقاء على المفتاح الحالي.</small>
            </div>
            <div class="form-group ha-ai-clear">
              <label class="ha-check" for="haAiClear"><input type="checkbox" id="haAiClear"><span>مسح المفتاح المحفوظ</span></label>
              <small class="muted">لا يُعرض المفتاح المحفوظ في الصفحة لأسباب أمنية.</small>
            </div>
          </div>
          <div class="msg" id="haAiMsg" role="alert" aria-live="polite"></div>
          <div class="actions"><button class="btn btn-success" type="submit">${icon("check")} حفظ إعدادات الذكاء الاصطناعي</button></div>
        </form>
      </div>
    </div>`;
  }

  function paintLogo() {
    const prev = $("haLogoPrev");
    if (!prev) return;
    prev.innerHTML = logoDraft ? `<img class="brand-img" src="${esc(logoDraft)}" alt="">` : icon("heart-pulse", 28);
    const clear = $("haLogoClear");
    if (clear) clear.hidden = !logoDraft;
  }

  function paintHero() {
    const prev = $("haHeroPrev");
    if (!prev) return;
    prev.innerHTML = heroDraft ? `<img class="brand-img" src="${esc(heroDraft)}" alt="">` : icon("home", 28);
    const clear = $("haHeroClear");
    if (clear) clear.hidden = !heroDraft;
  }

  function paintMapLink() {
    const link = $("haMapLink");
    const hint = $("haMapHint");
    if (!link || !hint) return;
    const latRaw = $("haLat").value.trim();
    const lngRaw = $("haLng").value.trim();
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    const ok =
      latRaw !== "" &&
      lngRaw !== "" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180;
    if (!ok) {
      link.hidden = true;
      hint.hidden = false;
      return;
    }
    link.href = "https://www.google.com/maps?q=" + encodeURIComponent(lat + "," + lng);
    link.hidden = false;
    hint.hidden = true;
  }

  function paintPhotos(prefix) {
    const list = prefix === "haDiscover" ? discoverPhotos : techPhotos;
    const grid = $(prefix + "Photos");
    if (!grid) return;
    const removeTxt = esc(T("إزالة الصورة"));
    grid.innerHTML = list.length
      ? list
          .map(
            (p, i) =>
              `<div class="ha-photo"><img src="${esc(p)}" alt=""><button type="button" class="ha-photo-x" data-remove-photo="${i}" aria-label="${removeTxt}" title="${removeTxt}">${icon("x", 14)}</button></div>`,
          )
          .join("")
      : `<div class="ha-empty">${esc(T("لا توجد صور بعد"))}</div>`;
    const count = $(prefix + "Count");
    if (count) count.textContent = list.length + " / " + MAX_PHOTOS;
    const file = $(prefix + "File");
    if (file) file.disabled = list.length >= MAX_PHOTOS;
    const label = document.querySelector('label[for="' + prefix + 'File"]');
    if (label) label.classList.toggle("disabled", list.length >= MAX_PHOTOS);
  }

  function fillContactFromView(view) {
    $("haPhone").value = decHtml(view.contactPhone || "");
    $("haEmail").value = decHtml(view.contactEmail || "");
    $("haWhatsapp").value = decHtml(view.whatsapp || "");
    const sl = view.socialLinks || {};
    $("haFacebook").value = decHtml(sl.facebook || "");
    $("haInstagram").value = decHtml(sl.instagram || "");
    $("haTwitter").value = decHtml(sl.twitter || "");
    $("haTiktok").value = decHtml(sl.tiktok || "");
    $("haYoutube").value = decHtml(sl.youtube || "");
  }

  function fillSection(prefix, view, key) {
    if (key === "discover") {
      $("haDiscoverTitleAr").value = decHtml(view.discoverTitleAr || "");
      $("haDiscoverTitleEn").value = decHtml(view.discoverTitleEn || "");
      $("haDiscoverTextAr").value = decHtml(view.discoverTextAr || "");
      $("haDiscoverTextEn").value = decHtml(view.discoverTextEn || "");
    } else {
      $("haTechTitleAr").value = decHtml(view.techTitleAr || "");
      $("haTechTitleEn").value = decHtml(view.techTitleEn || "");
      $("haTechTextAr").value = decHtml(view.techTextAr || "");
      $("haTechTextEn").value = decHtml(view.techTextEn || "");
    }
  }

  function applyAiKeyState(has) {
    const state = $("haAiKeyState");
    state.textContent = T(has ? "مفتاح محفوظ على الخادم" : "لم يُحفظ مفتاح بعد");
    state.className = "badge ha-key-badge " + (has ? "green" : "gray");
    $("haAiKey").placeholder = T(has ? "مفتاح محفوظ — اكتب مفتاحاً جديداً للتغيير" : "أدخل مفتاح API");
    $("haAiClear").disabled = !has;
    if (!has) $("haAiClear").checked = false;
  }

  function fillForms() {
    fillContactFromView(S);
    $("haAddressAr").value = decHtml(S.addressAr || "");
    $("haAddressEn").value = decHtml(S.addressEn || "");

    $("haOpenHr").value = S.openHr == null ? "" : String(S.openHr);
    $("haCloseHr").value = S.closeHr == null ? "" : String(S.closeHr);
    $("haHoursAr").value = decHtml(S.hoursAr || "");
    $("haHoursEn").value = decHtml(S.hoursEn || "");
    $("haEmergAr").value = decHtml(S.emergencyHoursAr || "");
    $("haEmergEn").value = decHtml(S.emergencyHoursEn || "");

    $("haLat").value = S.mapLat == null ? "" : String(S.mapLat);
    $("haLng").value = S.mapLng == null ? "" : String(S.mapLng);

    $("haAboutAr").value = decHtml(S.aboutAr || "");
    $("haAboutEn").value = decHtml(S.aboutEn || "");

    fillSection("haDiscover", S, "discover");
    fillSection("haTech", S, "tech");

    $("haAiEnabled").checked = !!S.aiEnabled;
    $("haAiBaseUrl").value = decHtml(S.aiBaseUrl || "");
    $("haAiModel").value = decHtml(S.aiModel || "");
    $("haAiKey").value = "";
    $("haAiClear").checked = false;
    $("haAiKey").disabled = false;
    applyAiKeyState(!!S.hasApiKey);

    paintLogo();
    paintHero();
    paintMapLink();
    paintPhotos("haDiscover");
    paintPhotos("haTech");
    resetCertForm();
  }

  /* ---------------- الحفظ العام ---------------- */

  function bindSave(formId, msgId, validate, request, onOk, onError) {
    const form = $(formId);
    const msg = $(msgId);
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (form.dataset.busy === "1") return;
      clearInvalid(form);
      showMsg(msg, "");
      const bad = validate ? validate() : null;
      if (bad) {
        showMsg(msg, bad.msg, false);
        (bad.fields || []).forEach(setInvalid);
        const first = bad.fields && bad.fields[0] ? $(bad.fields[0]) : null;
        if (first && typeof first.focus === "function") first.focus();
        return;
      }
      form.dataset.busy = "1";
      const btn = form.querySelector('button[type="submit"]');
      if (btn) {
        btn.classList.add("busy");
        btn.disabled = true;
      }
      try {
        const r = await request();
        if (r && r.status >= 200 && r.status < 300) {
          if (r.data && typeof r.data === "object" && "contactPhone" in r.data && "discoverPhotos" in r.data) {
            S = r.data;
          }
          onOk(r);
        } else {
          showMsg(msg, errText(r), false);
          toast(T("تعذّر الحفظ"), "err");
          if (typeof onError === "function") onError(r);
        }
      } catch (err) {
        showMsg(msg, "تعذّر الاتصال بالخادم", false);
        toast(T("تعذّر الاتصال بالخادم"), "err");
      } finally {
        form.dataset.busy = "";
        if (btn) {
          btn.classList.remove("busy");
          btn.disabled = false;
        }
      }
    });
  }

  /* ---------------- التحقق لكل نموذج ---------------- */

  function validateContact() {
    const phone = $("haPhone").value.trim();
    const email = $("haEmail").value.trim();
    const wa = $("haWhatsapp").value.trim();
    if (phone && (phone.length > 32 || !/^[0-9+\-\s()]+$/.test(phone) || digits(phone).length < 7 || digits(phone).length > 15)) {
      return { msg: "رقم الهاتف غير صالح", fields: ["haPhone"] };
    }
    if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return { msg: "البريد الإلكتروني غير صالح", fields: ["haEmail"] };
    }
    if (wa && (wa.length > 32 || !/^[0-9+\-\s()]+$/.test(wa) || digits(wa).length < 7 || digits(wa).length > 15)) {
      return { msg: "رقم الهاتف غير صالح", fields: ["haWhatsapp"] };
    }
    if (wa && (!phone || digits(wa) !== digits(phone))) {
      return { msg: "رقم واتساب يجب أن يطابق هاتف العيادة", fields: ["haWhatsapp", "haPhone"] };
    }
    const socials = ["haFacebook", "haInstagram", "haTwitter", "haTiktok", "haYoutube"];
    const bad = socials.filter((id) => {
      const v = $(id).value.trim();
      return v && !validSocialUrl(v);
    });
    if (bad.length) {
      return { msg: "رابط التواصل يجب أن يكون رابطاً كاملاً يبدأ بـ https:// أو http://", fields: bad };
    }
    return null;
  }

  function validateAddress() {
    const ar = $("haAddressAr").value.trim();
    const en = $("haAddressEn").value.trim();
    if (ar.length > 500) return { msg: "العنوان طويل جداً (الحد الأقصى 500 حرف)", fields: ["haAddressAr"] };
    if (en.length > 500) return { msg: "العنوان طويل جداً (الحد الأقصى 500 حرف)", fields: ["haAddressEn"] };
    return null;
  }

  function validateHours() {
    const openRaw = $("haOpenHr").value.trim();
    const closeRaw = $("haCloseHr").value.trim();
    const open = Number(openRaw);
    const close = Number(closeRaw);
    if (
      openRaw === "" ||
      closeRaw === "" ||
      !Number.isInteger(open) ||
      !Number.isInteger(close) ||
      open < 0 ||
      open > 23 ||
      close < 1 ||
      close > 24 ||
      open >= close
    ) {
      return { msg: "ساعات العمل غير صالحة: تأكد أن «من» أصغر من «إلى» (0–24)", fields: ["haOpenHr", "haCloseHr"] };
    }
    const lens = ["haHoursAr", "haHoursEn", "haEmergAr", "haEmergEn"].filter((id) => $(id).value.trim().length > 64);
    if (lens.length) return { msg: "ساعات العمل طويلة جداً (الحد الأقصى 64 حرفاً)", fields: lens };
    return null;
  }

  function parseMap() {
    const latRaw = $("haLat").value.trim();
    const lngRaw = $("haLng").value.trim();
    if (!latRaw && !lngRaw) return { ok: true, lat: null, lng: null };
    if (!latRaw || !lngRaw) {
      return {
        ok: false,
        msg: "أدخل خط العرض وخط الطول معاً، أو اتركهما فارغين لإزالة الموقع",
        fields: ["haLat", "haLng"],
      };
    }
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return {
        ok: false,
        msg: "إحداثيات الخريطة غير صالحة: خط العرض -90 إلى 90 وخط الطول -180 إلى 180",
        fields: ["haLat", "haLng"],
      };
    }
    return { ok: true, lat, lng };
  }

  function validateMap() {
    const p = parseMap();
    return p.ok ? null : p;
  }

  function validateAbout() {
    const ar = $("haAboutAr").value.trim();
    const en = $("haAboutEn").value.trim();
    if (ar.length > 4000) return { msg: "نص «من نحن» طويل جداً (حتى 4000 حرف)", fields: ["haAboutAr"] };
    if (en.length > 4000) return { msg: "نص «من نحن» طويل جداً (حتى 4000 حرف)", fields: ["haAboutEn"] };
    return null;
  }

  function validateSection(prefix) {
    const titleAr = $(prefix + "TitleAr").value.trim();
    const titleEn = $(prefix + "TitleEn").value.trim();
    const textAr = $(prefix + "TextAr").value.trim();
    const textEn = $(prefix + "TextEn").value.trim();
    if (titleAr.length > 120) return { msg: "عنوان القسم طويل جداً (حتى 120 حرفاً)", fields: [prefix + "TitleAr"] };
    if (titleEn.length > 120) return { msg: "عنوان القسم طويل جداً (حتى 120 حرفاً)", fields: [prefix + "TitleEn"] };
    if (textAr.length > 4000) return { msg: "نص القسم طويل جداً (حتى 4000 حرف)", fields: [prefix + "TextAr"] };
    if (textEn.length > 4000) return { msg: "نص القسم طويل جداً (حتى 4000 حرف)", fields: [prefix + "TextEn"] };
    const photos = prefix === "haDiscover" ? discoverPhotos : techPhotos;
    if (photos.length > MAX_PHOTOS) return { msg: "الحد الأقصى 6 صور لكل قسم", fields: [] };
    return null;
  }

  function validateCert() {
    const title = $("haCertTitle").value.trim();
    if (!title || title.length > 120) return { msg: "عنوان الشهادة مطلوب (حتى 120 حرفاً)", fields: ["haCertTitle"] };
    const issuer = $("haCertIssuer").value.trim();
    if (issuer.length > 120) return { msg: "اسم الجهة المانحة طويل جداً (حتى 120 حرفاً)", fields: ["haCertIssuer"] };
    return null;
  }

  function validateAi() {
    const baseUrl = $("haAiBaseUrl").value.trim();
    const model = $("haAiModel").value.trim();
    const clear = $("haAiClear").checked;
    const key = clear ? "" : $("haAiKey").value.trim();
    if (baseUrl) {
      let okUrl = false;
      if (baseUrl.length <= 255 && !/[\u0000-\u001f\u007f\s]/.test(baseUrl)) {
        try {
          const u = new URL(baseUrl);
          okUrl = u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash;
        } catch (e) {
          okUrl = false;
        }
      }
      if (!okUrl) return { msg: "رابط الواجهة يجب أن يكون رابط https صالحاً", fields: ["haAiBaseUrl"] };
    }
    if (model && (model.length > 120 || !/^[A-Za-z0-9._:\/-]{1,120}$/.test(model))) {
      return { msg: "اسم النموذج غير صالح", fields: ["haAiModel"] };
    }
    if (key && (key.length > 512 || /[\u0000-\u001f\u007f]/.test(key))) {
      return { msg: "مفتاح API طويل جداً (حتى 512 حرفاً)", fields: ["haAiKey"] };
    }
    const enabled = $("haAiEnabled").checked;
    const hasKeyAfter = key ? true : clear ? false : !!(S && S.hasApiKey);
    if (enabled && (!baseUrl || !hasKeyAfter)) {
      return {
        msg: "يجب ضبط رابط الواجهة ومفتاح API قبل تفعيل المساعد",
        fields: !baseUrl ? ["haAiBaseUrl"] : clear ? ["haAiClear"] : ["haAiKey"],
      };
    }
    return null;
  }

  /* ---------------- ربط النماذج ---------------- */

  function bindForms() {
    /* تواصل */
    bindSave(
      "haContact",
      "haContactMsg",
      validateContact,
      () =>
        api("POST", "/api/admin/settings/contact", {
          phone: $("haPhone").value.trim(),
          email: $("haEmail").value.trim(),
          whatsapp: $("haWhatsapp").value.trim(),
          facebook: $("haFacebook").value.trim(),
          instagram: $("haInstagram").value.trim(),
          twitter: $("haTwitter").value.trim(),
          tiktok: $("haTiktok").value.trim(),
          youtube: $("haYoutube").value.trim(),
        }),
      (r) => {
        fillContactFromView(S);
        showMsg($("haContactMsg"), "تم حفظ بيانات التواصل", true);
        toast(T("تم حفظ بيانات التواصل"), "ok");
      },
    );

    /* عنوان */
    bindSave(
      "haAddress",
      "haAddressMsg",
      validateAddress,
      () =>
        api("PUT", "/api/admin/settings/address", {
          addressAr: $("haAddressAr").value.trim(),
          addressEn: $("haAddressEn").value.trim(),
        }),
      () => {
        $("haAddressAr").value = decHtml(S.addressAr || "");
        $("haAddressEn").value = decHtml(S.addressEn || "");
        showMsg($("haAddressMsg"), "تم حفظ العنوان", true);
        toast(T("تم حفظ العنوان"), "ok");
      },
    );

    /* ساعات */
    bindSave(
      "haHours",
      "haHoursMsg",
      validateHours,
      () => {
        const open = Number($("haOpenHr").value.trim());
        const close = Number($("haCloseHr").value.trim());
        return api("PUT", "/api/admin/settings/hours", {
          openHr: open,
          closeHr: close,
          hoursAr: $("haHoursAr").value.trim(),
          hoursEn: $("haHoursEn").value.trim(),
          emergencyHoursAr: $("haEmergAr").value.trim(),
          emergencyHoursEn: $("haEmergEn").value.trim(),
        });
      },
      () => {
        $("haOpenHr").value = String(S.openHr);
        $("haCloseHr").value = String(S.closeHr);
        $("haHoursAr").value = decHtml(S.hoursAr || "");
        $("haHoursEn").value = decHtml(S.hoursEn || "");
        $("haEmergAr").value = decHtml(S.emergencyHoursAr || "");
        $("haEmergEn").value = decHtml(S.emergencyHoursEn || "");
        showMsg($("haHoursMsg"), "تم حفظ الساعات", true);
        toast(T("تم حفظ الساعات"), "ok");
      },
    );

    /* خريطة */
    bindSave(
      "haMap",
      "haMapMsg",
      validateMap,
      () => {
        const p = parseMap();
        return api("PUT", "/api/admin/settings/map", { lat: p.lat, lng: p.lng });
      },
      () => {
        $("haLat").value = S.mapLat == null ? "" : String(S.mapLat);
        $("haLng").value = S.mapLng == null ? "" : String(S.mapLng);
        paintMapLink();
        showMsg($("haMapMsg"), "تم حفظ الموقع", true);
        toast(T("تم حفظ الموقع"), "ok");
      },
    );

    /* شعار */
    bindSave(
      "haLogoForm",
      "haLogoMsg",
      null,
      () => api("PUT", "/api/admin/settings/logo", { logo: logoDraft }),
      () => {
        logoDraft = S.logo || "";
        paintLogo();
        showMsg($("haLogoMsg"), "تم حفظ الشعار", true);
        toast(T("تم حفظ الشعار"), "ok");
      },
    );

    /* صورة الواجهة الرئيسية */
    bindSave(
      "haHeroForm",
      "haHeroMsg",
      null,
      () => api("PUT", "/api/admin/settings/hero-image", { heroImage: heroDraft }),
      () => {
        heroDraft = S.heroImage || "";
        paintHero();
        showMsg($("haHeroMsg"), "تم حفظ صورة الواجهة", true);
        toast(T("تم حفظ صورة الواجهة"), "ok");
      },
    );

    /* من نحن */
    bindSave(
      "haAbout",
      "haAboutMsg",
      validateAbout,
      () =>
        api("PUT", "/api/admin/settings/about", {
          aboutAr: $("haAboutAr").value.trim(),
          aboutEn: $("haAboutEn").value.trim(),
        }),
      () => {
        $("haAboutAr").value = decHtml(S.aboutAr || "");
        $("haAboutEn").value = decHtml(S.aboutEn || "");
        showMsg($("haAboutMsg"), "تم حفظ قسم من نحن", true);
        toast(T("تم حفظ قسم من نحن"), "ok");
      },
    );

    /* أقسام: تعرّف على المكان + الأجهزة والتقنيات */
    [
      ["haDiscover", "discover"],
      ["haTech", "tech"],
    ].forEach(([prefix, key]) => {
      bindSave(
        prefix + "Form",
        prefix + "Msg",
        () => validateSection(prefix),
        () =>
          api("PUT", "/api/admin/settings/" + key, {
            titleAr: $(prefix + "TitleAr").value.trim(),
            titleEn: $(prefix + "TitleEn").value.trim(),
            textAr: $(prefix + "TextAr").value.trim(),
            textEn: $(prefix + "TextEn").value.trim(),
            photos: (prefix === "haDiscover" ? discoverPhotos : techPhotos).slice(),
          }),
        () => {
          if (key === "discover") {
            discoverPhotos = Array.isArray(S.discoverPhotos) ? S.discoverPhotos.slice() : [];
          } else {
            techPhotos = Array.isArray(S.techPhotos) ? S.techPhotos.slice() : [];
          }
          fillSection(prefix, S, key);
          paintPhotos(prefix);
          showMsg($(prefix + "Msg"), "تم حفظ القسم", true);
          toast(T("تم حفظ القسم"), "ok");
        },
      );

      $(prefix + "File").addEventListener("change", async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = "";
        if (!files.length) return;
        const msg = $(prefix + "Msg");
        const list = prefix === "haDiscover" ? discoverPhotos : techPhotos;
        clearInvalid($(prefix + "Form"));
        let errMsg = "";
        for (const f of files) {
          if (list.length >= MAX_PHOTOS) {
            errMsg = "الحد الأقصى 6 صور لكل قسم";
            break;
          }
          try {
            list.push(await readImageFile(f));
          } catch (err) {
            errMsg = err.message;
          }
        }
        paintPhotos(prefix);
        if (errMsg) showMsg(msg, errMsg, false);
        else showMsg(msg, "");
      });

      $(prefix + "Photos").addEventListener("click", (e) => {
        const btn = e.target.closest && e.target.closest("[data-remove-photo]");
        if (!btn) return;
        const idx = Number(btn.getAttribute("data-remove-photo"));
        const list = prefix === "haDiscover" ? discoverPhotos : techPhotos;
        if (Number.isInteger(idx) && idx >= 0 && idx < list.length) {
          list.splice(idx, 1);
          paintPhotos(prefix);
          showMsg($(prefix + "Msg"), "");
        }
      });
    });

    /* شعار: اختيار وإزالة */
    $("haLogoFile").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      showMsg($("haLogoMsg"), "");
      try {
        logoDraft = await readImageFile(f);
        paintLogo();
      } catch (err) {
        showMsg($("haLogoMsg"), err.message, false);
      }
    });
    $("haLogoClear").addEventListener("click", () => {
      logoDraft = "";
      paintLogo();
      showMsg($("haLogoMsg"), "");
    });

    /* صورة الواجهة الرئيسية: اختيار وإزالة */
    $("haHeroFile").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      showMsg($("haHeroMsg"), "");
      try {
        heroDraft = await readImageFile(f);
        paintHero();
      } catch (err) {
        showMsg($("haHeroMsg"), err.message, false);
      }
    });
    $("haHeroClear").addEventListener("click", () => {
      heroDraft = "";
      paintHero();
      showMsg($("haHeroMsg"), "");
    });

    /* خريطة: معاينة حية */
    $("haLat").addEventListener("input", paintMapLink);
    $("haLng").addEventListener("input", paintMapLink);

    /* الشهادات */
    bindCertForms();
    bindAiForm();

    /* تنظيف حالة الخطأ عند الكتابة */
    content.querySelectorAll("form").forEach((form) => {
      form.addEventListener("input", (e) => {
        const el = e.target;
        if (el && el.classList && el.classList.contains("invalid")) {
          el.classList.remove("invalid");
          el.removeAttribute("aria-invalid");
        }
      });
    });
  }

  /* ---------------- الشهادات ---------------- */

  function resetCertForm() {
    certEditingId = null;
    certCurrent = null;
    certImage = undefined;
    const title = $("haCertTitle");
    if (!title) return;
    title.value = "";
    $("haCertIssuer").value = "";
    $("haCertFile").value = "";
    $("haCertFormTitle").textContent = T("إضافة شهادة");
    $("haCertSubmit").innerHTML = icon("check", 14) + " " + esc(T("حفظ الشهادة"));
    $("haCertCancel").hidden = true;
    clearInvalid($("haCertForm"));
    showMsg($("haCertMsg"), "");
    paintCertImage();
  }

  function paintCertImage() {
    const prev = $("haCertImgPrev");
    if (!prev) return;
    const img = certImage !== undefined ? certImage : certCurrent && certCurrent.image ? certCurrent.image : "";
    prev.innerHTML = img ? `<img src="${esc(img)}" alt="">` : icon("graduation", 22);
    const clear = $("haCertImgClear");
    if (clear) clear.hidden = !img;
  }

  function certRowHtml(c) {
    const id = esc(c.id);
    const img = c.image
      ? `<img src="${esc(c.image)}" alt="">`
      : icon("graduation", 22);
    const demo = c.isDemo ? `<span class="badge orange">${esc(T("تجريبية"))}</span>` : "";
    return `<div class="ha-cert" data-cert-id="${id}">
      <span class="ha-cert-img">${img}</span>
      <div class="ha-cert-info">
        <div class="ha-cert-title">${esc(c.title || "")}</div>
        ${c.issuer ? `<div class="ha-cert-issuer muted">${esc(c.issuer)}</div>` : ""}
        ${demo}
      </div>
      <div class="ha-cert-acts">
        <button type="button" class="btn btn-gray btn-sm" data-cert-edit="${id}">${icon("edit", 14)} ${esc(T("تعديل"))}</button>
        <button type="button" class="btn btn-danger btn-sm" data-cert-del="${id}">${icon("trash", 14)} ${esc(T("حذف"))}</button>
      </div>
    </div>`;
  }

  function renderCerts() {
    const box = $("haCertList");
    if (!box) return;
    if (certsError) {
      box.innerHTML = `<div class="ha-empty ha-cert-err">
        <div>${esc(T(certsError))}</div>
        <button type="button" class="btn btn-gray btn-sm" id="haCertRetry">${icon("undo", 14)} ${esc(T("إعادة المحاولة"))}</button>
      </div>`;
      const retry = $("haCertRetry");
      if (retry) retry.onclick = loadCerts;
      return;
    }
    if (!certs.length) {
      box.innerHTML = `<div class="ha-empty">${esc(T("لا توجد شهادات بعد"))}</div>`;
      return;
    }
    box.innerHTML = certs.map(certRowHtml).join("");
  }

  async function loadCerts() {
    const box = $("haCertList");
    if (!box) return;
    certsError = "";
    if (!certsLoaded) {
      box.innerHTML = `<div class="ha-loading"><span class="ha-spin"></span><span>${esc(T("جارٍ تحميل الشهادات..."))}</span></div>`;
    }
    const r = await api("GET", "/api/admin/certificates");
    if (r.status === 200 && r.data && Array.isArray(r.data.items)) {
      certs = r.data.items;
      certsLoaded = true;
      certsError = "";
    } else if (r.status === 401) {
      return;
    } else {
      certsError = errText(r);
    }
    renderCerts();
  }

  function startEditCert(id) {
    const c = certs.find((x) => String(x.id) === String(id));
    if (!c) return;
    certEditingId = c.id;
    certCurrent = c;
    certImage = undefined;
    $("haCertTitle").value = decHtml(c.title || "");
    $("haCertIssuer").value = decHtml(c.issuer || "");
    $("haCertFile").value = "";
    $("haCertFormTitle").textContent = T("تعديل شهادة");
    $("haCertSubmit").innerHTML = icon("check", 14) + " " + esc(T("تحديث الشهادة"));
    $("haCertCancel").hidden = false;
    clearInvalid($("haCertForm"));
    showMsg($("haCertMsg"), "");
    paintCertImage();
    try {
      $("haCertForm").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) {
      /* ignore */
    }
    try {
      $("haCertTitle").focus({ preventScroll: true });
    } catch (e) {
      $("haCertTitle").focus();
    }
  }

  function bindCertForms() {
    $("haCertNew").addEventListener("click", () => {
      resetCertForm();
      try {
        $("haCertTitle").focus();
      } catch (e) {
        /* ignore */
      }
    });
    $("haCertCancel").addEventListener("click", resetCertForm);

    $("haCertFile").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      showMsg($("haCertMsg"), "");
      try {
        certImage = await readImageFile(f);
        clearInvalid($("haCertForm"));
        paintCertImage();
      } catch (err) {
        showMsg($("haCertMsg"), err.message, false);
      }
    });
    $("haCertImgClear").addEventListener("click", () => {
      certImage = null;
      paintCertImage();
      showMsg($("haCertMsg"), "");
    });

    bindSave(
      "haCertForm",
      "haCertMsg",
      validateCert,
      () => {
        const body = {
          title: $("haCertTitle").value.trim(),
          issuer: $("haCertIssuer").value.trim(),
        };
        if (certEditingId == null) {
          if (typeof certImage === "string") body.image = certImage;
          return api("POST", "/api/admin/certificates", body);
        }
        if (typeof certImage === "string") body.image = certImage;
        else if (certImage === null) body.image = null;
        return api("PUT", "/api/admin/certificates/" + encodeURIComponent(certEditingId), body);
      },
      () => {
        const wasEdit = certEditingId != null;
        resetCertForm();
        const okMsg = wasEdit ? "تم تحديث الشهادة" : "تمت إضافة الشهادة";
        showMsg($("haCertMsg"), okMsg, true);
        toast(T(okMsg), "ok");
        loadCerts();
      },
      (r) => {
        const code = r && r.data && r.data.code;
        if (code === "certificate_not_found") {
          resetCertForm();
          loadCerts();
        }
      },
    );

    $("haCertList").addEventListener("click", async (e) => {
      const editBtn = e.target.closest && e.target.closest("[data-cert-edit]");
      if (editBtn) {
        startEditCert(editBtn.getAttribute("data-cert-edit"));
        return;
      }
      const delBtn = e.target.closest && e.target.closest("[data-cert-del]");
      if (!delBtn) return;
      const id = delBtn.getAttribute("data-cert-del");
      if (!confirm(T("حذف هذه الشهادة؟"))) return;
      if (delBtn.dataset.busy === "1") return;
      delBtn.dataset.busy = "1";
      delBtn.classList.add("busy");
      delBtn.disabled = true;
      try {
        const r = await api("DELETE", "/api/admin/certificates/" + encodeURIComponent(id));
        if (r.status >= 200 && r.status < 300) {
          if (certEditingId != null && String(certEditingId) === String(id)) resetCertForm();
          showMsg($("haCertMsg"), "تم حذف الشهادة", true);
          toast(T("تم حذف الشهادة"), "ok");
          await loadCerts();
        } else {
          showMsg($("haCertMsg"), errText(r), false);
          toast(T("تعذّر الحذف"), "err");
          if (r && r.data && r.data.code === "certificate_not_found") {
            if (certEditingId != null && String(certEditingId) === String(id)) resetCertForm();
            loadCerts();
          }
        }
      } catch (err) {
        showMsg($("haCertMsg"), "تعذّر الاتصال بالخادم", false);
        toast(T("تعذّر الحذف"), "err");
      } finally {
        if (delBtn.isConnected) {
          delBtn.dataset.busy = "";
          delBtn.classList.remove("busy");
          delBtn.disabled = false;
        }
      }
    });

    $("haCertDemoBtn").addEventListener("click", async () => {
      if (!confirm(T("حذف جميع الشهادات التجريبية؟"))) return;
      const btn = $("haCertDemoBtn");
      if (btn.dataset.busy === "1") return;
      btn.dataset.busy = "1";
      btn.classList.add("busy");
      btn.disabled = true;
      try {
        const r = await api("DELETE", "/api/admin/certificates/demo");
        if (r.status >= 200 && r.status < 300) {
          const n = r.data && typeof r.data.deleted === "number" ? r.data.deleted : 0;
          if (n > 0) {
            showMsg($("haCertMsg"), "تم حذف الشهادات التجريبية", true);
            toast(T("تم حذف الشهادات التجريبية") + " (" + n + ")", "ok");
            await loadCerts();
          } else {
            showMsg($("haCertMsg"), "لا توجد شهادات تجريبية", true);
            toast(T("لا توجد شهادات تجريبية"), "ok");
          }
        } else {
          showMsg($("haCertMsg"), errText(r), false);
          toast(T("تعذّر الحذف"), "err");
        }
      } catch (err) {
        showMsg($("haCertMsg"), "تعذّر الاتصال بالخادم", false);
        toast(T("تعذّر الحذف"), "err");
      } finally {
        btn.dataset.busy = "";
        btn.classList.remove("busy");
        btn.disabled = false;
      }
    });
  }

  /* ---------------- الذكاء الاصطناعي ---------------- */

  function bindAiForm() {
    $("haAiClear").addEventListener("change", (e) => {
      if (e.target.checked) $("haAiKey").value = "";
      $("haAiKey").disabled = e.target.checked;
    });

    bindSave(
      "haAiForm",
      "haAiMsg",
      validateAi,
      () => {
        const body = {
          enabled: $("haAiEnabled").checked,
          baseUrl: $("haAiBaseUrl").value.trim(),
          model: $("haAiModel").value.trim(),
        };
        const clear = $("haAiClear").checked;
        const key = clear ? "" : $("haAiKey").value.trim();
        if (clear) body.clearApiKey = true;
        else if (key) body.apiKey = key;
        return api("PUT", "/api/admin/settings/ai", body);
      },
      (r) => {
        const d = r.data || {};
        S = Object.assign({}, S, {
          aiEnabled: !!d.aiEnabled,
          aiBaseUrl: d.aiBaseUrl == null ? null : d.aiBaseUrl,
          aiModel: d.aiModel == null ? null : d.aiModel,
          hasApiKey: !!d.hasApiKey,
        });
        $("haAiEnabled").checked = !!d.aiEnabled;
        $("haAiBaseUrl").value = d.aiBaseUrl ? decHtml(d.aiBaseUrl) : "";
        $("haAiModel").value = d.aiModel ? decHtml(d.aiModel) : "";
        $("haAiKey").value = "";
        $("haAiKey").disabled = false;
        $("haAiClear").checked = false;
        applyAiKeyState(!!d.hasApiKey);
        showMsg($("haAiMsg"), "تم حفظ إعدادات الذكاء الاصطناعي", true);
        toast(T("تم حفظ إعدادات الذكاء الاصطناعي"), "ok");
      },
    );
  }

  boot();
})();
