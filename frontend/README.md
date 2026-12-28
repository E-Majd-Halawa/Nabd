# نبض — Vite + React

مدير الحزم المعتمد: **npm** فقط (`package-lock.json` هو ملف القفل الوحيد؛ CI وDocker يستعملان `npm ci`). لا تستعمل pnpm.

```bash
npm ci
npm run dev         # الموقع على /  ولوحة العيادة على /clinic/
npm run build       # dist/ (صفحتا دخول: site + clinic)
```
حسابات تجريبية للوحة: admin/admin، reception/reception، doctor1/doctor1 …
الحالة وخطة المتابعة: `docs/MIGRATION.md`.
