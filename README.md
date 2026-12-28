# نبض — Nabd

نظام إدارة عيادة متعددة التخصصات: موقع عام للحجز + لوحة عمليات للموظفين
(إدارة، استقبال، أطباء، صيدلية، مختبر، مشتريات).

## البنية

| الجزء | التقنية | المجلد |
|---|---|---|
| الباك إند (API) | NestJS 10 + TypeScript + PostgreSQL 16 + TypeORM + Socket.io | `nabd-backend/` |
| الموقع العام + لوحة العيادة | Vite + React 18 (الموقع العام) ولوحة ClinicWeb | `frontend/` |
| النشر | Docker Compose (فرونت nginx + باك إند + PostgreSQL) | `docker-compose.yml` |
| النسخ الاحتياطي | سكربتات PostgreSQL | `ops/backup/` |
| التوثيق التشغيلي | نشر + runbook | `docs/` |

## التشغيل السريع (Docker — الطريقة الموصى بها)

المتطلبات: Docker مع إضافة Compose.

```bash
cp .env.example .env     # عدّل .env وضع أسراراً حقيقية (لا ترفعها إلى git أبداً)
docker compose up -d --build
docker compose ps
```

- خدمة `migrate` تطبّق migrations قاعدة البيانات تلقائياً قبل إقلاع الباك إند،
  والباك إند يرفض الإقلاع إذا بقيت migrations معلّقة.
- المنفذ المنشور الوحيد هو الفرونت (`HTTP_PORT` في `.env`، الافتراضي 8080).
  الباك إند وPostgreSQL على شبكة داخلية فقط.
- الفرونت (nginx) يقدّم الموقع ويمرّر `/api` و`/socket.io` إلى الباك إند على
  نفس الأصل، وهو شرط لعمل كوكي تحديث الجلسة (`sameSite=strict`).

### الروابط بعد التشغيل

| الرابط | الوصف |
|---|---|
| `http://localhost:8080/` | الموقع العام وحجز المواعيد |
| `http://localhost:8080/ClinicWeb/login.html` | دخول الموظفين (لوحة العيادة) |
| `http://localhost:8080/clinic/` | مدخل لوحة العيادة (Vite) |
| `http://localhost:8080/api/ready` | فحص جاهزية الباك إند وقاعدة البيانات |
| `http://localhost:8080/api/health` | فحص حياة الباك إند |

### الدخول والخروج

1. من الموقع العام اضغط «دخول الموظفين»، أو افتح
   `/ClinicWeb/login.html` مباشرة.
2. سجّل الدخول بحساب الموظف المخصص لك (الحسابات تُدار من داخل اللوحة؛
   لا توجد بيانات دخول منشورة في هذا المستودع للإنتاج).
3. للخروج اضغط زر «خروج» في الشريط العلوي للوحة. أغلق المتصفح بعدها
   خصوصاً على الأجهزة المشتركة.

### إيقاف وتحديث

```bash
docker compose down              # إيقاف (البيانات تبقى في volumes)
docker compose up -d --build     # إعادة بناء وتشغيل بعد تحديث الكود
docker compose logs -f backend   # سجلات الباك إند
```

> تحذير: `docker compose down -v` يحذف volumes بما فيها قاعدة البيانات.
> لا تستخدمه على بيانات حقيقية.

تفاصيل النشر للإنتاج (TLS، الأسرار، النسخ الاحتياطي، الاستعادة):
[docs/deploy.md](docs/deploy.md) — والتشغيل اليومي والحوادث:
[docs/runbook.md](docs/runbook.md).

## التطوير المحلي (بدون Docker للكود)

الباك إند:

```bash
cd nabd-backend
docker compose -f docker-compose.test.yml up -d   # PostgreSQL للتطوير/الاختبار
npm install
npm run build
npm run migration:run    # يتطلب DATABASE_URL (انظر nabd-backend/.env.example)
npm run start:dev        # http://localhost:3000/api
```

الفرونت:

```bash
cd frontend
npm install
npm run dev              # http://localhost:5173 — يمرّر /api إلى localhost:3000
npm run build            # بناء إنتاجي إلى frontend/dist
```

## الاختبارات وCI

- الباك إند: `npm run typecheck`، `npm run build`، `npm run lint`،
  `npm test` (unit + integration؛ يحتاج PostgreSQL).
- الفرونت: `npm run build`.
- GitHub Actions (`.github/workflows/ci.yml`) يشغّل فحوصات الباك إند
  وبناء الفرونت على فرعي `main` و`check-8e1bcd4` وعلى Pull Requests.
- Dependabot (`.github/dependabot.yml`) يقترح تحديثات اعتماديات أسبوعياً.

## النسخ الاحتياطي

```bash
ops/backup/pg-backup.sh                    # نسخة custom-format إلى $BACKUP_DIR
ops/backup/restore-verify.sh               # التحقق من أحدث نسخة (فحص أرشيف فعلي)
ops/backup/restore-verify.sh path/to/backup_YYYYMMDD_HHMMSS.dump
```

`restore-verify.sh` يفشل بوضوح عند غياب الملف أو أدوات PostgreSQL، ولا
يطبع نجاحاً إلا بعد قراءة الأرشيف فعلياً بـ`pg_restore --list`. لتمرين
استعادة كامل إلى قاعدة مؤقتة انظر [docs/deploy.md](docs/deploy.md).

## ملاحظة محتوى

أجزاء من محتوى الموقع العام (بيانات التواصل، الشهادات، آراء المرضى،
أرقام التقييم) موسومة حالياً كمحتوى تجريبي إلى أن تُستبدل ببيانات
موثقة من العيادة قبل أي إطلاق حقيقي. لا تنشر الموقع للمرضى قبل مراجعة
هذا المحتوى واستبداله.
