import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #certifications)
function SecCertifications() {
  return (
<section id="certifications">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="cert_eyebrow">قبل الإطلاق</span>
            <h2 data-i18n="cert_title">الشهادات والاعتمادات (محتوى تجريبي)</h2>
          </div>
          <div className="cert-grid reveal" id="certGrid"></div>
        </div>
      </section>
  );
}
export default memo(SecCertifications);
