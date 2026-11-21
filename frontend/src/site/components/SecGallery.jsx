import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #gallery)
function SecGallery() {
  return (
<section id="gallery">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="gallery_eyebrow">لمحة من الداخل</span>
            <h2 data-i18n="gallery_title">تعرّف على مكانك قبل ما توصل</h2>
            <p data-i18n="gallery_desc">جولة سريعة داخل عيادة نبض.</p>
          </div>
          <div className="gallery-grid reveal" id="galleryGrid"></div>
          <div className="sub-head reveal"><h3>أحدث الأجهزة والتقنيات</h3><p>تقنيات تمنحك تشخيصًا أدق — مرّر المؤشر فوق البطاقات لتكتشف أجهزتنا.</p></div>
          <div className="tech-grid reveal" id="techGrid"></div>
        </div>
      </section>
  );
}
export default memo(SecGallery);
