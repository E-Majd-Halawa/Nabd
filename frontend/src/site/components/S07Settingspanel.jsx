import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S07Settingspanel() {
  return (
    <>
<div className="settings-panel" id="settingsPanel">
      <div className="settings-row">
        <h4 data-i18n="set_colors">اللون الرئيسي</h4>
        <div className="color-swatches" id="colorSwatches"></div>
      </div>
      <div className="settings-row">
        <h4 data-i18n="set_bullets">إظهار النقاط الزخرفية</h4>
        <div className="segmented">
          <button className="seg-btn" id="bulletsOn" data-i18n="set_show">
            إظهار
          </button>
          <button className="seg-btn" id="bulletsOff" data-i18n="set_hide">
            إخفاء
          </button>
        </div>
      </div>
      <button className="reset-btn" id="resetBtn" data-i18n="set_reset">
        إعادة الضبط
      </button>
    </div>
    </>
  );
}
export default memo(S07Settingspanel);
