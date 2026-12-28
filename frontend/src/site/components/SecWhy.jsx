import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #why)
function SecWhy() {
  return (
<section id="why">
        <div className="wrap why">
          <div className="reveal">
            <div className="gauge-wrap">
              <div className="gauge">
                <div className="gauge-inner">
                  <b>--</b>
                  <span data-i18n="gauge_label">رضا المرضى: بيانات غير منشورة بعد (محتوى تجريبي)</span>
                </div>
              </div>
            </div>
            <div className="flip-grid" id="flipGrid"></div>
          </div>
          <div className="reveal">
            <span className="eyebrow" data-i18n="why_eyebrow">لماذا نبض؟</span>
            <h2 style={{marginTop: '14px', fontSize: 'clamp(1.6rem, 3vw, 2.2rem)'}} data-i18n="why_title">
              تجربة طبية مختلفة، بمعايير عالمية
            </h2>
            <p style={{color: 'var(--ink-soft)', marginTop: '16px'}} data-i18n="why_desc">
              مرّر المؤشر فوق البطاقات المجاورة لتكتشف المزيد من مميزاتنا.
            </p>
          </div>
        </div>
      </section>
  );
}
export default memo(SecWhy);
