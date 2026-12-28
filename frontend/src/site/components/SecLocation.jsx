import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #location)
function SecLocation() {
  return (
<section id="location" hidden>
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="map_eyebrow">موقعنا</span>
            <h2 data-i18n="map_title">تعال زورنا</h2>
          </div>
          <div className="map-wrap reveal" id="mapWrap">
            <div className="map-info">
              <h3 data-i18n="map_info_title">عيادة نبض</h3>
              <p id="mapAddr" hidden><span className="fi">📍</span><span id="mapAddrText"></span></p>
              <p id="mapHours" hidden><span className="fi">🕘</span><span id="mapHoursText"></span></p>
              <p id="mapEmerg" hidden><span className="fi">🚨</span><span id="mapEmergText"></span></p>
              <p id="mapPhone" hidden><span className="fi">📞</span><a id="mapPhoneLink"></a></p>
              <a href="#" target="_blank" rel="noopener noreferrer" className="btn btn-ghost" style={{marginTop: '14px'}} data-i18n="map_directions" id="mapDirections" hidden>فتح في خرائط جوجل ↗</a>
            </div>
            <iframe className="map-frame" id="mapFrame" loading="lazy" title="خريطة موقع عيادة نبض" referrerPolicy="no-referrer-when-downgrade" hidden></iframe>
          </div>
        </div>
      </section>
  );
}
export default memo(SecLocation);
