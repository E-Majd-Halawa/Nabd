import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #blog)
function SecBlog() {
  return (
<section id="blog" hidden><div className="wrap"><div className="section-head reveal"><span className="eyebrow">المدونة والنصائح الطبية</span><h2>نصائح من أطباء نبض</h2><p>اضغط على أي مقال لقراءته دون مغادرة الصفحة.</p></div><div className="blog-grid reveal" id="blogGrid"></div></div></section>
  );
}
export default memo(SecBlog);
