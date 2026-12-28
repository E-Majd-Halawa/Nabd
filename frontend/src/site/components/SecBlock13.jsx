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
                  في حالة طارئة اتصل برقم الطوارئ المحلي أو توجّه لأقرب مستشفى. رقم طوارئ العيادة غير منشور بعد (محتوى تجريبي).
                </p>
              </div>
            </div>
            <span className="btn btn-white" aria-disabled="true" data-i18n="emg_btn">رقم الطوارئ غير منشور بعد</span>
          </div>
        </div>
      </section>
  );
}
export default memo(SecBlock13);
