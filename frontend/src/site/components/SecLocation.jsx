import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #location)
function SecLocation() {
  return (
<section id="location">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="map_eyebrow">موقعنا</span>
            <h2 data-i18n="map_title">تعال زورنا</h2>
          </div>
          <div className="map-wrap reveal">
            <div className="map-info">
              <h3 data-i18n="map_info_title">عيادة نبض</h3>
              <p data-i18n="map_addr">📍 نابلس، فلسطين</p>
              <p data-i18n="map_hours">
                🕘 السبت–الخميس: 9ص–5م
              </p>
              <p data-i18n="map_phone">📞 رقم التواصل يُنشر قبل الإطلاق (محتوى تجريبي)</p>
              <a href="https://maps.google.com/maps?q=Nablus%20Palestine&z=14" target="_blank" className="btn btn-ghost" style={{marginTop: '14px'}} data-i18n="map_directions">فتح في خرائط جوجل ↗</a>
            </div>
            <iframe className="map-frame" src="https://maps.google.com/maps?q=Nablus%20Palestine&z=14&output=embed" loading="lazy" title="خريطة موقع عيادة نبض" referrerPolicy="no-referrer-when-downgrade"></iframe>
          </div>
        </div>
      </section>
  );
}
export default memo(SecLocation);
