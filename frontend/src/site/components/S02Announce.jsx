import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S02Announce() {
  return (
    <>
<div className="announce">
      <div className="wrap" style={{overflow: 'hidden'}}>
        <div className="announce-track" id="announceTrack"></div>
      </div>
    </div>
    </>
  );
}
export default memo(S02Announce);
