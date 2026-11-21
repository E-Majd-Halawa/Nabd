import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #services)
function SecServices() {
  return (
<section id="services">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="services_eyebrow">خدماتنا</span>
            <h2 data-i18n="services_title">رعاية شاملة تحت سقف واحد</h2>
            <p data-i18n="services_desc">
              اضغط على أي خدمة لمعرفة التفاصيل الكاملة.
            </p>
          </div>
          <div className="bento reveal" id="bentoGrid"></div>
        </div>
      </section>
  );
}
export default memo(SecServices);
