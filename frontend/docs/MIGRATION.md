# حالة التحويل إلى React وخطة المتابعة

## ما أُنجز
**موقع نبض (`/`)** — `src/site/`
- كل HTML صار مكوّنات JSX مولَّدة من `index.html` (19 قسماً + الهيكل: Header, Footer, Chat, Settings…) في `src/site/components/`.
- `style.css` كما هو (يُستورد في `main.jsx`).
- السلوك الحي (اللغة، الثيم، الأطباء والحجز عبر API، الفاحص، المعرض…) ما زال `legacy/script.js` (منقول حرفياً، تعديلان فقط: دالة `onReady` بدل حدث `load`) ويُحمَّل مرة واحدة بعد رسم React.
- جرّبته في Chromium بدون أخطاء JS: 11 بطاقة خدمة، آراء، أسئلة شائعة، تنظيف شاشة التحميل.

**لوحة العيادة (`/clinic/#/…`)** — `src/clinic/`
- هيكل React (HashRouter) يستضيف صفحات `public/ClinicWeb/*.html` الحالية داخل `LegacyFrame`، ويُبقي رابط المتصفح متزامناً مع تنقّل الصفحات (جرّبته: دخول admin، تنقّل القائمة، تغيير الرابط يدوياً).
- `src/clinic/pages/index.js` سجلّ الصفحات المنقولة؛ أي صفحة مسجّلة هناك تحلّ محل النسخة القديمة.

## لم يُنجز (ولماذا)
صفحات اللوحة (~900KB JS ضمن 40 صفحة) **لم تُنقل إلى React بعد**. السبب الجوهري:
`js/core/realtime.js` يلفّ `DB.insert/update/remove/set` لمزامنة الجداول
(`appointments, visits, patients, doctors, clinics, specialties, services, settings`) مع الخادم
(OCC + Socket.io). صفحة React تكتب في `localStorage` مباشرة **ستتجاوز المزامنة بصمت**
وتُفسد التطابق مع الخادم وموقع نبض.

## الترتيب المقترح
1. نقل طبقة البيانات: `db.js` + `realtime.js` + `permissions.js` + `auth.js` إلى وحدات ESM وhook مثل `useTable(name)`
   (اشتراك في التغيّرات) بنفس مفاتيح التخزين `clinic_*` كي تعمل الصفحات القديمة والجديدة معاً.
2. `CrudPage` عام بديل `initCrud` (crud.js) ← ينقل دفعة واحدة: الأطباء، العيادات، التخصصات، الجنسيات، الخدمات، الجنسيات، الموردين، كتالوج الفحوصات.
3. Layout (القائمة + الشريط) بالمكوّنات؛ ثم إخفاء chrome الصفحات القديمة داخل الإطار.
4. الصفحات الثقيلة بالترتيب: patients ← appointments ← visit ← cashier/invoice ← lab/rx ← reports.
5. الموقع العام: استبدال دوال `render*()` في `legacy/script.js` بمكوّنات (الأسئلة، الأسعار، الآراء أسهلها، ثم الأطباء والحجز).

## مجهول/محدود
- لم أستطع تنفيذ `npm install` (لا شبكة)، فلم أشغّل `vite build` فعلياً. تحقّقت بـ esbuild وChromium؛
  `react-router-dom` غير مثبّت عندي فاختُبر الهيكل بنسخة بديلة صغيرة للموجّه. شغّل `npm install && npm run build` وأخبرني بأي خطأ.
- لا يوجد خادم SQLite محلي بعد الآن؛ للتطوير شغّل `npm run dev` (يمرّر `/api` و`/socket.io` إلى `localhost:3000` عبر `vite.config.js`)، وللإنتاج ابنِ `npm run build` وقدّم `dist/` عبر nginx/Docker (انظر `README.md` الجذري).
