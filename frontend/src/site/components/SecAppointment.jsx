import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #appointment)
function SecAppointment() {
  return (
<section id="appointment">
        <div className="wrap">
          <div className="appt reveal">
            <div className="appt-grid">
              <div className="appt-side">
                <span className="eyebrow" style={{background: 'rgba(255, 255, 255, 0.15)', color: '#fff'}} data-i18n="appt_eyebrow">احجز موعدك</span>
                <h2 style={{marginTop: '16px'}} data-i18n="appt_title">
                  خطوة واحدة تفصلك عن الاستشارة
                </h2>
                <p data-i18n="appt_desc">
                  املأ النموذج وسيتواصل معك فريقنا خلال ساعات العمل لتأكيد
                  موعدك.
                </p>
                <ul className="appt-perks">
                  <li data-i18n="perk1">⏱️ تأكيد الموعد خلال 24 ساعة</li>
                  <li data-i18n="perk2">🔔 تذكير تلقائي قبل الموعد</li>
                  <li data-i18n="perk3">🔒 بياناتك محفوظة وسرّية بالكامل</li>
                </ul>
                <button type="button" className="btn share-btn" id="shareBtn" style={{marginTop: '22px'}}>
                  <span id="shareIco">🔗</span>
                  <span data-i18n="share_btn">مشاركة الصفحة</span>
                </button>
              </div>
              <form id="apptForm">
                <div className="form-row">
                  <div>
                    <label data-i18n="lbl_name">الاسم الكامل</label><input id="fname" type="text" required />
                  </div>
                  <div>
                    <label data-i18n="lbl_phone">رقم الهاتف</label><input id="fphone" type="tel" placeholder="05xxxxxxxx" required />
                  </div>
                </div>
                <div className="form-row">
                  <div>
                    <label data-i18n="lbl_dept">القسم الطبي</label><select id="fdept"></select>
                  </div>
                  <div>
                    <label data-i18n="lbl_doctor">الطبيب المفضل (اختياري)</label><select id="fdoctor"></select>
                  </div>
                </div>
                <div className="form-row">
                  <div>
                    <label data-i18n="lbl_date">التاريخ المفضل</label><input id="fdate" type="date" />
                  </div>
                  <div>
                    <label data-i18n="lbl_time">الفترة المفضلة</label>
                    <div className="time-toggle">
                      <label className="time-opt"><input type="radio" name="ftime" value="morning" defaultChecked /><span data-i18n="time_morning">☀️ صباحًا</span></label>
                      <label className="time-opt"><input type="radio" name="ftime" value="evening" /><span data-i18n="time_evening">🌙 مساءً</span></label>
                    </div>
                  </div>
                </div>
                <div className="form-full">
                  <label data-i18n="lbl_notes">ملاحظات (اختياري)</label><textarea id="fmsg" rows="2"></textarea>
                </div>
                <div className="form-full">
                  <label style={{fontWeight: 400}}><input id="fconsent" type="checkbox" required /> <span data-i18n="lbl_consent">أوافق على حفظ اسمي ورقم هاتفي لغرض حجز الموعد والتواصل معي بشأنه، ولا تُشارك بياناتي مع أي جهة أخرى.</span></label>
                </div>
                <p className="booking-notice" id="bookingNotice" role="alert" hidden></p>
                <button type="submit" className="btn btn-solid submit-btn" data-i18n="btn_confirm">
                  تأكيد طلب الحجز
                </button>
                <div className="toast" id="toast">
                  <span id="toastMsg" data-i18n="toast_msg">✅ تم حجزك بنجاح. احتفظ برمز الحجز وأحضره عند وصولك إلى العيادة: ستكمل بقية بيانات التسجيل ثم تدفع رسوم الكشف.</span>
                  <span className="bid" id="toastBid"></span>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>
  );
}
export default memo(SecAppointment);
