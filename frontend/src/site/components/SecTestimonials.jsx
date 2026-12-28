import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #testimonials)
function SecTestimonials() {
  return (
<section id="testimonials">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="testi_eyebrow">محتوى تجريبي</span>
            <h2 data-i18n="testi_title">آراء المرضى (أمثلة تجريبية)</h2>
          </div>
        </div>
        <div className="marquee">
          <div className="marquee-track" id="track"></div>
        </div>
      </section>
  );
}
export default memo(SecTestimonials);
