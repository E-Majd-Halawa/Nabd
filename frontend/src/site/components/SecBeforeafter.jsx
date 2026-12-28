import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #beforeafter)
function SecBeforeafter() {
  return (
<section id="beforeafter" hidden><div className="wrap"><div className="section-head reveal"><span className="eyebrow">قبل وبعد</span><h2>أمثلة تجريبية — تُستبدل بنتائج موثقة وبموافقة المرضى قبل الإطلاق</h2><p>اسحب الشريط لمقارنة الحالة قبل العلاج وبعده.</p></div><div className="ba-grid reveal" id="baGrid"></div></div></section>
  );
}
export default memo(SecBeforeafter);
