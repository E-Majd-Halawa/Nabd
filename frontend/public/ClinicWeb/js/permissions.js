'use strict';
/* ==========================================================
   permissions.js  –  الأدوار والصلاحيات وخصوصية الحقول (بيانات فقط)
   لإضافة دور أو صلاحية أو إخفاء حقل عدّل هذا الملف فقط.
   ملاحظة: التطبيق هنا على مستوى الواجهة (UX). الحماية الفعلية
   يجب أن تتكرر في الـ Backend عند ربط النظام بسيرفر.
   ========================================================== */

// home: الصفحة التي يُحوَّل إليها الدور بعد الدخول
const ROLES = {
  admin:      { label: 'مدير',      home: 'dashboard.html' },
  reception:  { label: 'استقبال',   home: 'dashboard.html' },
  doctor:     { label: 'طبيب',      home: 'dashboard.html' },
  pharmacist: { label: 'صيدلاني',   home: 'dashboard.html' },
  lab:        { label: 'فني مختبر', home: 'dashboard.html' },
  purchasing: { label: 'مشتريات ولوازم', home: 'dashboard.html' }
};

// '*' = كل شيء. مفتاح "x.write" يعني التعديل، و"x" يعني العرض فقط.
const PERMS = {
  // المدير: عرض فقط لكل بيانات المرضى والمواعيد والفواتير والزيارات والوصفات والمختبر والمخزون.
  // لا يضيف مرضى ولا يحجز ولا يقدّم أي علاج (لا visit.write ولا rx.dispense ولا lab.results ...).
  // ويحتفظ بإدارة النظام فقط: الأطباء والتخصصات والعيادات والخدمات والجنسيات وحسابات المستخدمين.
  // لجعله عرضاً فقط في كل شيء احذف 'manage' و 'users' من القائمة.
  admin:      ['dashboard', 'patients', 'timeline', 'appointments', 'appointments.status', 'queue', 'invoices', 'cash', 'reports', 'myday', 'visit', 'templates', 'templates.shared', 'rx', 'rx.print', 'doc.print', 'medicines', 'lab', 'lab.override', 'lab.print', 'labtests', 'supplies', 'supplies.write', 'manage', 'users', 'review.list', 'review.approve', 'review.hide', 'review.delete', 'audit', 'account'],
  reception:  ['dashboard', 'patients', 'patients.write', 'appointments', 'appointments.write', 'appointments.status', 'queue', 'invoices', 'invoices.write', 'cash', 'cash.write', 'supplies', 'account'],
  doctor:     ['dashboard', 'myday', 'tasks', 'templates', 'templates.write', 'visit', 'visit.write', 'lab.print', 'rx.print', 'doc.print', 'patients', 'timeline', 'appointments', 'appointments.status', 'account'],   // يرى مرضاه ومواعيده فقط
  pharmacist: ['dashboard', 'rx', 'rx.print', 'rx.dispense', 'medicines', 'medicines.write', 'supplies', 'supplies.write', 'account'],
  lab:        ['dashboard', 'lab', 'lab.results', 'lab.print', 'labtests', 'labtests.write', 'account'],
  purchasing: ['dashboard', 'supplies', 'supplies.write', 'account']   // مسؤول المشتريات واللوازم: صفحاته فقط، بلا أي بيانات مرضى
};

// الصلاحية المطلوبة لفتح كل صفحة (صفحة غير مذكورة = متاحة لأي مستخدم مسجّل)
const PAGE_PERM = {
  'dashboard.html': 'dashboard',
  'patients.html': 'patients',
  'timeline.html': 'timeline',        // الخط الزمني للمريض (مدير: كل المرضى | طبيب: مرضاه وزياراته فقط)
  'appointments.html': 'appointments',
  'online.html': 'patients.write',    // الحجوزات الأونلاين: الاستقبال (إكمال تسجيل من حجز من الموقع ثم تسجيل الحضور)
  'apptslip.html': 'appointments',    // طباعة ورقة الموعد وبطاقة المريض
  'queue.html': 'queue',              // شاشة عرض الطابور (الاستقبال والمدير)
  'invoice.html': 'invoices',
  'daily.html': 'cash',              // ملخص نهاية اليوم للاستقبال: حضور/غياب/ملغي + المقبوض + الفواتير غير المسددة
  'cashier.html': 'cash',             // الصندوق: دفعات وسندات قبض، مرتجعات، مصاريف، إغلاق الصندوق (الاستقبال يعدّل | المدير عرض فقط)
  'receipt.html': 'cash',            // طباعة سند قبض / مرتجع / مصروف / تقرير إغلاق
  'reports.html': 'reports',          // التقارير والرسوم البيانية (المدير فقط: بيانات مالية)
  'myday.html': 'myday',
  'visit.html': 'visit',
  'tasks.html': 'tasks',              // مهام وملاحظات الطبيب (خاصة به فقط)
  'templates.html': 'templates',      // قوالب التشخيص والوصفات (الطبيب: قوالبه + المشتركة | المدير: المشتركة)
  'rx.html': 'rx',
  'medicines.html': 'medicines',
  'lab.html': 'lab',
  'labtests.html': 'labtests',
  'supplies.html': 'supplies', 'purchases.html': 'supplies', 'suppliers.html': 'supplies', 'purchaseprint.html': 'supplies',
  'labprint.html': 'lab.print',
  'rxprint.html': 'rx.print',
  'doselabel.html': 'rx.print',     // ملصقات جرعة الدواء للمريض (من الوصفات المصروفة)
  'docprint.html': 'doc.print',      // طباعة الشهادات الطبية وتقارير الإجازة والتحويلات (الطبيب صاحبها + المدير عرضاً)
  'doctors.html': 'manage', 'clinics.html': 'manage', 'services.html': 'manage',
  'specialties.html': 'manage', 'nationalities.html': 'manage', 'settings.html': 'manage',
  'reviews.html': 'review.list',      // مراجعات المرضى: الاعتماد/الإخفاء/الحذف (المدير فقط)
  'home-admin.html': 'manage',        // إدارة الصفحة الرئيسية (المدير فقط)
  'users.html': 'users',
  'audit.html': 'audit',
  'account.html': 'account'
};

/* ---------- خصوصية الحقول ----------
   لكل كيان: ما الحقول التي يراها كل دور. '*' = الكل. دور غير مذكور = لا يرى شيئاً.
   الحقل غير المسموح لا يُعرض ولا يُطبع ولا يظهر في ملف المريض. */
const FIELD_ACCESS = {
  patient: {
    admin:      ['*'],
    reception:  ['name', 'birth', 'gender', 'nat', 'tel', 'mobile', 'address', 'friend', 'friendTel', 'note', 'allergies', 'chronic', 'img', 'date'],
    doctor:     ['name', 'birth', 'gender', 'nat', 'mobile', 'allergies', 'chronic', 'img', 'date'],
    pharmacist: ['name', 'birth', 'gender', 'allergies'],
    lab:        ['name', 'birth', 'gender']
  },
  // حقول الزيارة السريرية
  visit: {
    admin:      ['*'],
    doctor:     ['*'],
    pharmacist: ['diagnosis'],
    reception:  [],
    lab:        []
  }
};
