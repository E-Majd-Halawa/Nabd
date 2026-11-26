// Central catalog of API error codes.
// Each entry: { status, message_ar } (Arabic, user-displayable).
// Add an entry here whenever a new code is raised by a code path.

export interface ErrorCatalogEntry {
  status: number;
  message_ar: string;
}

export const ERROR_CATALOG: Record<string, ErrorCatalogEntry> = {
  validation_failed: { status: 400, message_ar: 'بيانات غير صالحة' },
  payload_too_large: { status: 413, message_ar: 'حجم الطلب كبير جداً' },
  malformed_json: { status: 400, message_ar: 'تنسيق JSON غير صالح' },
  rate_limited: { status: 429, message_ar: 'تم تجاوز الحد المسموح من الطلبات' },
  internal_error: { status: 500, message_ar: 'حدث خطأ داخلي في الخادم' },
  refresh_reuse_detected: { status: 401, message_ar: 'تم إعادة استخدام رمز التحديث' },
  refresh_invalid: { status: 401, message_ar: 'رمز التحديث غير صالح' },
  invalid_credentials: { status: 401, message_ar: 'اسم المستخدم أو كلمة المرور غير صحيحة' },
  // public booking contract codes (raised by future booking module)
  name: { status: 422, message_ar: 'الاسم غير صالح' },
  phone: { status: 422, message_ar: 'رقم الهاتف غير صالح' },
  limit: { status: 409, message_ar: 'تم بلوغ الحد الأقصى للحجوزات' },
  nodoctor: { status: 409, message_ar: 'لا يوجد طبيب متاح' },
  noslot: { status: 409, message_ar: 'الموعد غير متاح' },
  // stale conflict (optimistic concurrency)
  stale: { status: 409, message_ar: 'تم تعديل السجل من قبل مستخدم آخر' },
  bad_refs: { status: 400, message_ar: 'مراجع غير صالحة' },
  slot_taken: { status: 409, message_ar: 'الموعد محجوز مسبقاً' },
  visit_exists: { status: 409, message_ar: 'الزيارة موجودة مسبقاً' },
  duplicate_patient: { status: 409, message_ar: 'المريض موجود مسبقاً' },
  bad_cursor: { status: 400, message_ar: 'مؤشر الصفحات غير صالح' },
  bad_status: { status: 400, message_ar: 'حالة غير صالحة' },
  invalid_hours: { status: 400, message_ar: 'ساعات العمل غير صالحة' },
  invalid_logo: { status: 400, message_ar: 'شعار غير صالح' },
  service_not_found: { status: 400, message_ar: 'الخدمة غير موجودة' },
  visit_service_not_configured: { status: 409, message_ar: 'خدمة الكشف غير مهيأة' },
  // pharmacy catalog + stock (steps 19-20)
  medicine_exists: { status: 409, message_ar: 'الدواء موجود مسبقاً' },
  bad_name: { status: 400, message_ar: 'اسم الدواء غير صالح' },
  bad_price: { status: 400, message_ar: 'السعر غير صالح' },
  bad_min_stock: { status: 400, message_ar: 'الحد الأدنى للمخزون غير صالح' },
  expired_batch: { status: 400, message_ar: 'تاريخ انتهاء الدفعة غير صالح' },
  bad_lot: { status: 400, message_ar: 'رقم الدفعة غير صالح' },
  bad_qty: { status: 400, message_ar: 'الكمية غير صالحة' },
  medicine_inactive: { status: 409, message_ar: 'الدواء غير مفعّل' },
  bad_idempotency_key: { status: 400, message_ar: 'مفتاح منع التكرار غير صالح' },
  idempotency_key_reuse: { status: 422, message_ar: 'تم استخدام مفتاح منع التكرار بطلب مختلف' },
};

export type ErrorCode = keyof typeof ERROR_CATALOG;

export function isKnownCode(code: string): code is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_CATALOG, code);
}
