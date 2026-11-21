import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S06Settingsbtn() {
  return (
    <>
<button className="settings-btn" id="settingsBtn" title="إعدادات العرض" aria-label="إعدادات العرض">
      ⚙️
    </button>
    </>
  );
}
export default memo(S06Settingsbtn);
