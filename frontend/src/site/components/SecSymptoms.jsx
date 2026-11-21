import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #symptoms)
function SecSymptoms() {
  return (
<section id="symptoms"><div className="wrap"><div className="section-head reveal"><span className="eyebrow">فحص الأعراض السريع</span><h2>بماذا تشعر اليوم؟</h2><p>أداة إرشادية سريعة ترشّح لك القسم المناسب — وليست تشخيصًا طبيًا.</p></div><div className="sym reveal"><div className="sym-bar"><i id="symBar"></i></div><div id="symBody"></div></div></div></section>
  );
}
export default memo(SecSymptoms);
