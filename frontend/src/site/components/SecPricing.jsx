import { memo } from 'react';

// مولَّد آلياً من index.html (قسم #pricing)
function SecPricing() {
  return (
<section id="pricing">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow" data-i18n="pricing_eyebrow">الباقات والدفع</span>
            <h2 data-i18n="pricing_title">اختر الباقة المناسبة لك</h2>
          </div>
          <div className="pricing-grid reveal" id="pricingGrid"></div>
          <div className="pay-methods reveal">
            <div className="pay-chip">💳 Visa</div>
            <div className="pay-chip">💳 Mastercard</div>
            <div className="pay-chip">
              💵 <span data-i18n="pay_cash">نقدًا</span>
            </div>
            <div className="pay-chip">
              🏥 <span data-i18n="pay_ins">تأمين صحي</span>
            </div>
          </div>
          <p className="pay-note reveal" data-i18n="pay_note">
            🔒 جميع المعاملات مشفّرة ومحمية بالكامل.
          </p>
        </div>
      </section>
  );
}
export default memo(SecPricing);
