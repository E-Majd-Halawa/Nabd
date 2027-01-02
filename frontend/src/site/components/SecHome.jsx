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
          <div className="hero-visual" hidden>
            <div className="hero-photo">
              <img id="heroImg" alt="" hidden />
            </div>
          </div>
        </div>
      </section>
  );
}
export default memo(SecHome);
