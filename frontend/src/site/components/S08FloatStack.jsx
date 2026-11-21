import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S08FloatStack() {
  return (
    <>
<div className="float-stack">
      <button className="float-btn chat-btn" id="chatBtn" title="مساعد نبض الذكي" aria-label="فتح الشات مع المساعد الذكي">✨</button>
      <a className="float-btn whatsapp-btn wa-pill" href="https://wa.me/972599242015?text=%D9%85%D8%B1%D8%AD%D8%A8%D9%8B%D8%A7%D8%8C%20%D8%A8%D8%AF%D9%8A%20%D8%A3%D8%AD%D8%AC%D8%B2%20%D9%85%D9%88%D8%B9%D8%AF%20%D9%81%D9%8A%20%D8%B9%D9%8A%D8%A7%D8%AF%D8%A9%20%D9%86%D8%A8%D8%B6" target="_blank" rel="noopener" aria-label="تواصل عبر واتساب">💬<span data-i18n="wa_label">واتساب</span></a>
      <button className="float-btn top-btn" id="topBtn" title="أعلى الصفحة" aria-label="العودة لأعلى الصفحة">
        ↑
      </button>
    </div>
    </>
  );
}
export default memo(S08FloatStack);
