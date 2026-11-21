import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #calc)
function SecCalc() {
  return (
<section id="calc"><div className="wrap"><div className="section-head reveal"><span className="eyebrow">حاسبات صحية سريعة</span><h2>احسب مؤشر كتلة جسمك</h2><p>أدخل وزنك وطولك لتحصل على نتيجة ونصيحة فورية.</p></div><div className="calc reveal"><div className="calc-form"><label>الوزن (كغ)</label><input id="bw" type="number" min="20" max="300" placeholder="70" /><label style={{marginTop: '12px'}}>الطول (سم)</label><input id="bh" type="number" min="100" max="230" placeholder="170" /><button type="button" className="btn btn-solid" id="bmiBtn" style={{marginTop: '18px', width: '100%', justifyContent: 'center'}}>احسب</button></div><div className="calc-out"><div className="bmi-gauge" id="bmiGauge"><div><b id="bmiVal">--</b><span id="bmiCat">أدخل بياناتك</span></div></div><p id="bmiTip">ستظهر النصيحة هنا.</p></div></div><div style={{height: '22px'}}></div><div className="calc vac reveal"><div><h3>💉 حاسبة مواعيد التطعيمات</h3><label>تاريخ ميلاد الطفل</label><input id="vdob" type="date" /><button type="button" className="btn btn-solid" id="vacBtn" style={{marginTop: '18px', width: '100%', justifyContent: 'center'}}>احسب المواعيد</button><small className="vac-note" id="vacNote">جدول عام استرشادي؛ الجدول الرسمي يحدده طبيب الأطفال ووزارة الصحة.</small></div><ul className="vac-list" id="vacList"></ul></div></div></section>
  );
}
export default memo(SecCalc);
