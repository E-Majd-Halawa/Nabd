import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #resources)
function SecResources() {
  return (
<section id="resources">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow">أدوات ومعرفة</span>
            <h2>أدوات صحية ونصائح من أطبائنا</h2>
          </div>
          <div className="res-tabs reveal">
            <button type="button" className="chip-f active" data-res="calc">الحاسبات الصحية</button>
            <button type="button" className="chip-f" data-res="blog" hidden>المدونة والنصائح</button>
          </div>
        </div>
      </section>
  );
}
export default memo(SecResources);
