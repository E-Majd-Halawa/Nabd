import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S00Loader() {
  return (
    <>
<div id="loader" aria-hidden="true"><svg viewBox="0 0 400 80"><path d="M0,40 L110,40 L130,10 L150,70 L170,40 L190,40 L210,25 L225,40 L400,40" /></svg><b>نبض</b></div>
    </>
  );
}
export default memo(S00Loader);
