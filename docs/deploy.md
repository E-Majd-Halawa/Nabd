# Deploy — نشر نبض للإنتاج

النشر المدعوم حالياً: Docker Compose على خادم واحد
(`docker-compose.yml` في جذر المستودع). الخدمات:

- `frontend` — nginx يقدّم بناء Vite الثابت (الموقع العام + `/clinic/` +
  لوحة `/ClinicWeb/`) ويمرّر `/api` و`/socket.io` إلى الباك إند على نفس
  الأصل (شرط كوكي `sameSite=strict`).
- `backend` — NestJS API، شبكة داخلية فقط، غير منشور للخارج.
- `migrate` — خدمة لمرة واحدة تطبّق TypeORM migrations ثم تخرج؛ الباك إند
  ينتظر نجاحها ويرفض الإقلاع مع migrations معلّقة.
- `postgres` — PostgreSQL 16، شبكة داخلية فقط، بياناته في volume `pgdata`.
  ملفات الرفع في volume `backend-storage`.

## قبل أول نشر

1. خادم لينكس مع Docker وإضافة Compose، ومنفذ HTTP متاح.
2. نسخ المستودع إلى الخادم.
3. إنشاء ملف البيئة من المثال وتعبئة أسرار حقيقية:

   ```bash
   cp .env.example .env
   # عدّل .env:
   #   POSTGRES_PASSWORD  كلمة مرور طويلة عشوائية بأحرف URL-safe فقط
   #                      (حروف وأرقام و- و_) لأنها تدخل في DATABASE_URL
   #   JWT_SECRET         ناتج: openssl rand -hex 32
   #   HTTP_PORT          المنفذ المنشور (الافتراضي 8080)
   chmod 600 .env
   ```

   `.env` مستثنى من git. لا ترفع أسراراً حقيقية إلى المستودع أبداً،
   ولا تستخدم قيم `change-me-*` من `.env.example` خارج اختبار مؤقت.

## النشر

```bash
docker compose up -d --build
docker compose ps                 # كل الخدمات up، وmigrate بحالة exited (0)
curl -fsS http://localhost:${HTTP_PORT:-8080}/api/ready
docker compose logs -f backend frontend
```

ثم افتح الموقع على `http://<host>:<HTTP_PORT>/` ودخول الموظفين على
`/ClinicWeb/login.html` (الخروج بزر «خروج» في الشريط العلوي للوحة).

## TLS ونطاق عام

Compose ينشر HTTP فقط. لأي نشر عام ضع وكيلاً عكسياً بTLS أمامه
(Caddy/Traefik/nginx على المضيف أو موازن أحمال سحابي) يمرّر إلى
`127.0.0.1:<HTTP_PORT>`، وقيّد منفذ الفرونت على localhost عندها
(مثال: `HTTP_PORT` مع ربط `127.0.0.1:` في `ports`). لا تنشر PostgreSQL
أو الباك إند مباشرة أبداً. اترك `CORS_ORIGIN` فارغاً ما دام المتصفح
يصل إلى `/api` عبر نفس الأصل.

## التحديث

```bash
git pull
docker compose up -d --build      # migrate تطبّق أي migrations جديدة أولاً
curl -fsS http://localhost:${HTTP_PORT:-8080}/api/ready
```

خذ نسخة احتياطية قبل أي تحديث فيه migrations، وتأكد أن التراجع ممكن
قبل الاعتماد على `migration:revert`.

## النسخ الاحتياطي والاستعادة

```bash
# نسخة (custom format) إلى $BACKUP_DIR (الافتراضي /tmp/backups):
DATABASE_URL=postgres://<user>:<pass>@<host>:5432/<db> ops/backup/pg-backup.sh

# التحقق من أحدث نسخة — فحص أرشيف فعلي بـ pg_restore --list،
# ويفشل بوضوح عند غياب الملف أو أدوات PostgreSQL:
ops/backup/restore-verify.sh
ops/backup/restore-verify.sh /path/to/backup_YYYYMMDD_HHMMSS.dump
```

ملاحظات تشغيلية:

- `pg-backup.sh` يحتاج `pg_dump` و`DATABASE_URL` يصل إلى قاعدة البيانات.
  من داخل شبكة Compose يمكن تشغيله عبر حاوية مؤقتة على نفس الشبكة، أو
  انشر PostgreSQL على `127.0.0.1` فقط لغرض النسخ. لا تنشره للإنترنت.
- انقل النسخ خارج الخادم (تخزين كائنات/خادم آخر) وجدولها (cron/systemd
  timer)؛ نسخة على نفس القرص لا تحمي من فقدان الخادم.
- تمرين استعادة كامل دوري إلى قاعدة مؤقتة (لا يلمس الإنتاج؛ السكربت
  يرفض أي قاعدة لا يحتوي اسمها verify/scratch/restore_test):

  ```bash
  RESTORE_VERIFY_DB_URL=postgres://<user>:<pass>@<host>:5432/nabd_verify \
  RESTORE_VERIFY_CONFIRM=restore-into-scratch-db \
  ops/backup/restore-verify.sh /path/to/backup.dump
  ```

- الاستعادة الفعلية للإنتاج عملية يدوية مدروسة: أوقف الباك إند،
  استعد بـ`pg_restore --clean --if-exists --no-owner` إلى القاعدة
  الهدف، شغّل `docker compose up -d` وتحقق من `/api/ready` وتسجيل
  الدخول قبل إعادة فتح الخدمة للمرضى.

## إيقاف

```bash
docker compose down        # البيانات تبقى في volumes
```

`docker compose down -v` يحذف قاعدة البيانات وملفات الرفع — للبيئات
المؤقتة فقط.

## قائمة فحص قبل إطلاق حقيقي لمرضى

- [ ] أسرار إنتاج حقيقية في `.env` (لا قيم المثال)، وصلاحياته 600.
- [ ] TLS فعّال، والمنافذ المنشورة هي 443 فقط (و80 للتحويل).
- [ ] نسخ احتياطي مجدول خارج الخادم + تمرين استعادة ناجح وموثق.
- [ ] محتوى الموقع العام التجريبي (تواصل/شهادات/آراء/تقييمات) استُبدل
      ببيانات موثقة من العيادة، ورقم طوارئ حقيقي منشور إن وُجدت خدمة.
- [ ] حسابات الموظفين أُنشئت بكلمات مرور قوية من داخل اللوحة.
- [ ] مراقبة وتنبيهات على `/api/ready` وامتلاء القرص وقاعدة البيانات.
