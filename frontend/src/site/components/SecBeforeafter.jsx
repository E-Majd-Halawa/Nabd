import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #beforeafter)
function SecBeforeafter() {
  return (
<section id="beforeafter" hidden><div className="wrap"><div className="section-head reveal"><span className="eyebrow">قبل وبعد</span><h2>نتائج موثقة بموافقة المرضى</h2><p>تُعرض الحالات الموثقة فقط بعد موافقة المرضى.</p></div><div className="ba-grid reveal" id="baGrid"></div></div></section>
  );
}
export default memo(SecBeforeafter);
