import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #block13)
function SecBlock13() {
  return (
<section id="emergencyBlock" hidden>
        <div className="wrap">
          <div className="emergency reveal">
            <div className="emergency-left">
              <div className="emergency-ico">🚨</div>
              <div>
                <h3 data-i18n="emg_title">حالة طارئة؟</h3>
                <p id="emgDesc"></p>
              </div>
            </div>
            <a className="btn btn-white" id="emgBtn" hidden></a>
          </div>
        </div>
      </section>
  );
}
export default memo(SecBlock13);
