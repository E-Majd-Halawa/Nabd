import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S10Minicta() {
  return (
    <>
<div className="mini-cta" id="miniCta">
      <span data-i18n="mini_cta_text">احجز موعدك بدقيقة واحدة</span>
      <a href="#appointment" className="btn btn-solid" data-i18n="cta_book">احجز موعدك</a>
    </div>
    </>
  );
}
export default memo(S10Minicta);
