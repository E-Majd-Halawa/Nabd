import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #doctors)
function SecDoctors() {
  return (
<section id="doctors">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="doctors_eyebrow">فريقنا</span>
            <h2 data-i18n="doctors_title">عقول تصغي قبل أن تصف</h2>
          </div>
          <div className="doc-filter reveal" id="docFilter"></div>
          <div className="doc-carousel-wrap reveal">
            <button className="carousel-btn cprev" id="cPrev" aria-label="السابق">
              ›
            </button>
            <div className="doc-grid" id="docGrid"></div>
            <button className="carousel-btn cnext" id="cNext" aria-label="التالي">
              ‹
            </button>
          </div>
        </div>
      </section>
  );
}
export default memo(SecDoctors);
