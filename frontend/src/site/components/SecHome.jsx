import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #home)
function SecHome() {
  return (
<section className="hero" id="home">
        <div className="wrap hero-grid">
          <div className="reveal">
            <span className="eyebrow" data-i18n="hero_eyebrow">عيادة نبض — رعاية طبية متكاملة</span>
            <h1>
              <span data-i18n="hero_title_pre">نهتم بـ</span>
              <span className="rotate-word" id="rotateWord">صحتك</span><span data-i18n="hero_title_post"> كأنها قصتنا الخاصة</span>
            </h1>
            <p className="lead" data-i18n="hero_lead">
              فريق طبي متعدد التخصصات، تشخيص دقيق، ومتابعة رقمية مستمرة — كل ذلك
              في مكان واحد يضع راحتك أولًا.
            </p>
            <div className="hero-cta">
              <a href="#appointment" className="btn btn-solid" data-i18n="hero_cta1">احجز استشارتك الآن</a>
              <a href="#services" className="btn btn-ghost" data-i18n="hero_cta2">تعرّف على خدماتنا</a>
            </div>
            <ul className="trust-strip">
              <li>
                <span className="ts-ico">⚕️</span>
                <span data-i18n="trust_ins">اسأل الاستقبال عن التأمين الصحي</span>
              </li>
            </ul>
          </div>
          {/* Decorative brand card only (slogan + ECG line) — no measurements or simulated readings. */}
          <div className="hero-visual" id="heroVisual" hidden>
            <div className="vitals-card" id="tiltCard">
              <div className="hero-photo">
                <img id="heroImg" alt="" hidden />
              </div>
              <div className="vitals-glass">
                <div className="vitals-top">
                  <span id="heroBrandTitle" data-i18n="hero_brand_title">نبضك الآن</span>
                </div>
                <svg className="ecg" viewBox="0 0 400 80" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                  <path d="M0,42 L40,42 L52,42 L58,18 L66,68 L74,42 L90,42 L102,42 L108,28 L116,52 L124,42 L160,42 L172,42 L178,12 L188,72 L198,42 L220,42 L232,42 L238,30 L246,50 L254,42 L290,42 L302,42 L308,20 L316,66 L324,42 L360,42 L400,42" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </section>
  );
}
export default memo(SecHome);
