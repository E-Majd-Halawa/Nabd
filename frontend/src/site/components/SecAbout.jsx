import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #about)
function SecAbout() {
  return (
<section id="about">
        <div className="wrap about-grid">
          <div className="reveal">
            <span className="eyebrow" data-i18n="about_eyebrow">من نحن</span>
            <h2 style={{marginTop: '14px', fontSize: 'clamp(1.6rem, 3vw, 2.2rem)'}} data-i18n="about_title">
              قصتنا في خدمة صحتك (محتوى تجريبي)
            </h2>
            <p data-i18n="about_p1">
              عيادة نبض تأسست من إيمان بسيط: أن الرعاية الصحية يجب أن تكون
              إنسانية أولًا، ومدعومة بالعلم والتقنية ثانيًا. نجمع بين خبرة
              أطبائنا وذكاء الأدوات الرقمية لنقدّم تجربة علاجية متكاملة.
            </p>
            <div className="milestones" id="milestones"></div>
          </div>
          <div className="helix-wrap reveal">
            <svg viewBox="0 0 200 420" width="200" height="420" aria-hidden="true"><g transform="translate(100,18)" style={{'--i': '0'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,44)" style={{'--i': '1'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,70)" style={{'--i': '2'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,96)" style={{'--i': '3'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,122)" style={{'--i': '4'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,148)" style={{'--i': '5'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,174)" style={{'--i': '6'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,200)" style={{'--i': '7'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,226)" style={{'--i': '8'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,252)" style={{'--i': '9'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,278)" style={{'--i': '10'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,304)" style={{'--i': '11'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,330)" style={{'--i': '12'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,356)" style={{'--i': '13'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g><g transform="translate(100,382)" style={{'--i': '14'}}><line className="hl" x1="-70" x2="70" /><circle className="ha" cx="-70" r="7" /><circle className="hb" cx="70" r="7" /></g></svg>
          </div>
        </div>
      </section>
  );
}
export default memo(SecAbout);
