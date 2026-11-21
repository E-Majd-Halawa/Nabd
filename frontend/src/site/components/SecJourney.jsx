import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #journey)
function SecJourney() {
  return (
<section id="journey">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="journey_eyebrow">رحلة المريض</span>
            <h2 data-i18n="journey_title">من أول اتصال حتى آخر متابعة</h2>
          </div>
          <div className="journey reveal" id="journeyGrid"></div>
        </div>
      </section>
  );
}
export default memo(SecJourney);
