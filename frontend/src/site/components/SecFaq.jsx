import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #faq)
function SecFaq() {
  return (
<section id="faq">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="faq_eyebrow">الأسئلة الشائعة</span>
            <h2 data-i18n="faq_title">كل ما تحتاج معرفته</h2>
          </div>
          <div className="faq reveal" id="faqList"></div>
        </div>
      </section>
  );
}
export default memo(SecFaq);
