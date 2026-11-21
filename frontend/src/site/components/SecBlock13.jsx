import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #block13)
function SecBlock13() {
  return (
<section>
        <div className="wrap">
          <div className="emergency reveal">
            <div className="emergency-left">
              <div className="emergency-ico">🚨</div>
              <div>
                <h3 data-i18n="emg_title">حالة طارئة؟</h3>
                <p data-i18n="emg_desc">
                  فريق الطوارئ جاهز لاستقبالك على مدار الساعة.
                </p>
              </div>
            </div>
            <a href="tel:+970000000" className="btn btn-white" data-i18n="emg_btn">اتصل الآن</a>
          </div>
        </div>
      </section>
  );
}
export default memo(SecBlock13);
