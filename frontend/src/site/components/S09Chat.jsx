import { memo } from 'react';

// مولَّد آلياً من index.html — بنية ثابتة؛ السلوك الحي في ../legacy/script.js
function S09Chat() {
  return (
    <>
<div className="chat" id="chat" role="dialog" aria-label="مساعد نبض"><div className="chat-head"><span>🤖 مساعد نبض الذكي</span><button id="chatClose" aria-label="إغلاق">✕</button></div><div className="chat-msgs" id="chatMsgs"></div><form className="chat-form" id="chatForm"><input id="chatIn" placeholder="اكتب سؤالك..." autoComplete="off" /><button className="btn btn-solid" type="submit">إرسال</button></form></div>
    </>
  );
}
export default memo(S09Chat);
