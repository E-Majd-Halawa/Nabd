import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S08FloatStack() {
  return (
    <>
<div className="float-stack">
      <button className="float-btn chat-btn" id="chatBtn" title="مساعد نبض الذكي" aria-label="فتح الشات مع المساعد الذكي">✨</button>
      <a className="float-btn whatsapp-btn wa-pill" href="#appointment" aria-label="حجز موعد">📅<span data-i18n="cta_book">احجز موعدك</span></a>
      <button className="float-btn top-btn" id="topBtn" title="أعلى الصفحة" aria-label="العودة لأعلى الصفحة">
        ↑
      </button>
    </div>
    </>
  );
}
export default memo(S08FloatStack);
