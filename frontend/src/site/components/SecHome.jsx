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
                <span className="ts-stars" aria-hidden="true">★★★★★</span>
                <span><b>4.9</b> <span data-i18n="trust_rating">تقييم المرضى</span></span>
              </li>
              <li>
                <span className="ts-ico">⏱️</span>
                <span><b data-count="18">0</b> <span data-i18n="stat1">عامًا من الخبرة</span></span>
              </li>
              <li>
                <span className="ts-ico">⚕️</span>
                <span data-i18n="trust_ins">نقبل التأمين الصحي</span>
              </li>
            </ul>
            <div className="live-strip" id="liveStrip" aria-live="polite">
              <div className="ls-item">
                <span className="ls-dot" id="lsDot"></span>
                <div><b id="lsPatients">--</b><span id="lsPatientsLbl">مرضى اليوم</span></div>
              </div>
              <div className="ls-item">
                <span className="ls-ico">⏱️</span>
                <div><b id="lsSlot">--</b><span id="lsSlotLbl">أقرب موعد متاح</span></div>
              </div>
              <a href="#appointment" className="ls-book" id="lsBook">احجز الآن</a>
            </div>
          </div>
          <div className="hero-visual reveal" id="heroVisual">
            <div className="vitals-card" id="tiltCard"><div className="hero-photo"></div><div className="vitals-glass">
              <div className="vitals-top">
                <span data-i18n="vitals_title">نبضك الآن</span>
                <span className="live-dot"></span>
                <span data-i18n="vitals_live">مباشر</span>
              </div>
              <svg className="ecg" viewBox="0 0 400 80" preserveaspectratio="none">
                <path d="M0,42 L40,42 L52,42 L58,18 L66,68 L74,42 L90,42 L102,42 L108,28 L116,52 L124,42 L160,42 L172,42 L178,12 L188,72 L198,42 L220,42 L232,42 L238,30 L246,50 L254,42 L290,42 L302,42 L308,20 L316,66 L324,42 L360,42 L400,42" />
              </svg>
              <div className="vitals-row">
                <div className="vital">
                  <b>72</b><span data-i18n="v1">نبض/د</span>
                </div>
                <div className="vital">
                  <b>98٪</b><span data-i18n="v2">أكسجين</span>
                </div>
                <div className="vital">
                  <b>36.6°</b><span data-i18n="v3">حرارة</span>
                </div>
              </div></div>
            </div>
          </div>
        </div>
      </section>
  );
}
export default memo(SecHome);
