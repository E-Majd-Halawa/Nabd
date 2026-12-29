import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #gallery)
function SecGallery() {
  return (
<section id="gallery" hidden>
        <div className="wrap">
          <div className="section-head reveal" id="discoverHead" hidden>
            <span className="eyebrow" data-i18n="gallery_eyebrow">لمحة من الداخل</span>
            <h2 id="discoverTitle"></h2>
            <p id="discoverText" style={{whiteSpace: 'pre-line'}}></p>
          </div>
          <div className="gallery-grid reveal" id="galleryGrid" hidden></div>
          <div className="sub-head reveal" id="techHead" hidden><h3 id="techTitle"></h3><p id="techText" style={{whiteSpace: 'pre-line'}}></p></div>
          <div className="tech-grid reveal" id="techGrid" hidden></div>
        </div>
      </section>
  );
}
export default memo(SecGallery);
