import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S03Header() {
  return (
    <>
<header>
      <nav className="wrap">
        <div className="brand"><svg className="logo-mark" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" /><path d="M5 22h8l3-9 5 17 4-12 2 4h8" /></svg><span className="logo-word">نبض</span></div>
        <div className="nav-links">
          <a href="#services" data-i18n="nav_services">الخدمات</a>
          <a href="#gallery" data-i18n="nav_gallery">المعرض</a>
          <a href="#symptoms">فحص الأعراض</a>
          <a href="#about" data-i18n="nav_about">من نحن</a>
          <a href="#journey" data-i18n="nav_journey">رحلة المريض</a>
          <a href="#doctors" data-i18n="nav_doctors">الأطباء</a>
          <a href="#pricing" data-i18n="nav_pricing">الأسعار</a>
          <a href="#faq" data-i18n="nav_faq">الأسئلة</a>
        </div>
        <div className="nav-right">
          <button className="icon-btn burger" id="burger" aria-label="القائمة" aria-expanded="false">☰</button>
          <button className="icon-btn" id="themeBtn" title="تبديل الوضع الليلي" aria-label="تبديل الوضع الليلي">
            🌙
          </button>
          <button className="icon-btn lang-btn" id="langBtn" aria-label="تبديل اللغة">
            EN
          </button>
          <a className="btn btn-login" id="loginBtn" href="ClinicWeb/dashboard.html" data-i18n="btn_login">
            تسجيل الدخول
          </a>
          <a href="#appointment" className="btn btn-solid" data-i18n="cta_book">احجز موعدك</a>
        </div>
      </nav>
    </header>
    </>
  );
}
export default memo(S03Header);
