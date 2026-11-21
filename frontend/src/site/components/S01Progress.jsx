import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S01Progress() {
  return (
    <>
<div id="progress"></div>
    </>
  );
}
export default memo(S01Progress);
