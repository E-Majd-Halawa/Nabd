import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S05SiteFoot() {
  return (
    <>
<footer className="site-foot">
      <div className="wrap">
        <div className="foot-cta">
          <div>
            <h3 data-i18n="foot_cta_t">صحتك تستحق عناية أفضل</h3>
            <p data-i18n="foot_cta_p">احجز استشارتك اليوم وابدأ رحلتك مع فريق نبض.</p>
          </div>
          <div className="foot-cta-btns">
            <a href="#appointment" className="btn btn-white" data-i18n="cta_book">احجز موعدك</a>
            <a href="tel:+972599242015" className="btn foot-call" data-i18n="emg_btn">اتصل الآن</a>
          </div>
        </div>

        <div className="foot-grid">
          <div>
            <div className="brand foot-brand"><svg className="logo-mark" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" /><path d="M5 22h8l3-9 5 17 4-12 2 4h8" /></svg><span className="logo-word">نبض</span></div>
            <p className="foot-about" data-i18n="foot_about">
              مركز طبي متعدد التخصصات يضع راحة المريض وسلامته في صميم كل خدمة نقدّمها.
            </p>
            <div className="foot-social">
              <a className="social-btn" href="https://instagram.com" target="_blank" rel="noopener" aria-label="Instagram">📷</a>
              <a className="social-btn" href="https://facebook.com" target="_blank" rel="noopener" aria-label="Facebook">📘</a>
              <a className="social-btn" href="https://wa.me/972599242015" target="_blank" rel="noopener" aria-label="WhatsApp">💬</a>
            </div>
          </div>
          <div>
            <h4 data-i18n="foot_links">روابط سريعة</h4>
            <ul className="foot-links">
              <li><a href="#services" data-i18n="nav_services">خدماتنا</a></li>
              <li><a href="#doctors" data-i18n="nav_doctors">أطباؤنا</a></li>
              <li><a href="#pricing" data-i18n="nav_pricing">الأسعار</a></li>
              <li><a href="#faq" data-i18n="nav_faq">الأسئلة الشائعة</a></li>
              <li><a href="#resources">أدوات ونصائح</a></li>
              <li><a href="ClinicWeb/dashboard.html" data-i18n="cta_staff_login">دخول الموظفين</a></li>
            </ul>
          </div>
          <div>
            <h4 data-i18n="foot_contact">تواصل معنا</h4>
            <ul className="foot-contact">
              <li><span className="fi">📍</span><span>نابلس، فلسطين</span></li>
              <li><span className="fi">📞</span><a href="tel:+972599242015" dir="ltr">00972599242015</a></li>
              <li><span className="fi">✉️</span><a href="mailto:hello@nabd-clinic.example">hello@nabd-clinic.example</a></li>
            </ul>
          </div>
          <div>
            <h4 data-i18n="foot_hours">ساعات العمل</h4>
            <ul className="foot-hours">
              <li><span className="fi">🕘</span><span data-i18n="hours1">السبت–الخميس: 9ص–5م</span></li>
              <li><span className="fi live"></span><span data-i18n="hours2">الطوارئ: 24 ساعة</span></li>
            </ul>
            <div className="foot-map" aria-label="موقع العيادة">
              <div className="foot-map-fallback">
                <b>📍 نابلس، فلسطين</b>
                <span>عيادة نبض — وسط المدينة</span>
              </div>
              <iframe title="خريطة عيادة نبض" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=Nablus%20Palestine&z=14&output=embed"></iframe>
            </div>
          </div>
        </div>

        <div className="foot-bottom">
          <span data-i18n="foot_rights">© 2026 عيادة نبض — جميع الحقوق محفوظة</span>
          <a href="#home" className="foot-top" aria-label="العودة للأعلى">↑</a>
        </div>
      </div>
    </footer>
    </>
  );
}
export default memo(S05SiteFoot);
