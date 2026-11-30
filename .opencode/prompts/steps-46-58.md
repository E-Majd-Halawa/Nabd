# STEPS 46–58 SPEC — Notifications & Documents (P8), Reports & Audit (P9), Files (P10)

Place at `.opencode/prompts/steps-46-58.md`. Read `AGENTS.md` first (invariants win).

## 0. Protocol (identical to `steps-11-20.md` §0, `steps-21-33.md` §0 "Extra rules", `steps-34-45.md` §0 — they apply verbatim)

**Precondition:** `.opencode/plans/steps-34-45.state.md` shows 34–45 DONE; full gate green; the permission matrix and route-completeness gate pass. Otherwise STOP.
**One step per turn (46 → 58), then STOP and wait for `NEXT`.** State file: `.opencode/plans/steps-46-58.state.md`.

### Human decisions needed (ask if not already written in `BACKEND_MASTER_PLAN.md` §13)
- **Q6** retention period for health data and audit logs — default used here: clinical records are NEVER auto-deleted; audit log kept 7 years; non-clinical operational tables purged on short windows (step 54).
- Whether a doctor may see OTHER doctors' visits of the same patient in the timeline (step 50) — default: **no, own visits only**.
- **Q7** hosting/object storage choice (step 55) — default: S3-compatible API (MinIO locally), `local` filesystem driver for dev/tests.

### Rules for this file
1. **No clinical content in notifications, logs, audit meta, or export file names.** Notification text may contain a patient's name only when the recipient is entitled to that patient (their doctor, or reception).
2. **Everything that reads patient data goes through `filterFields` and doctor scoping.** Extend `permissions.matrix.mjs` for every route; derive expectations from `PERMS`.
3. **Pagination:** every new list endpoint uses the keyset envelope `{items, nextCursor}`.
4. **Uploads/exports are hostile input/output:** validate by content, never by client-declared type or name; sanitize every filename; never reflect user input into headers unescaped.
5. Cite the frontend (`grep -rl` under `nabd-react/public/ClinicWeb/js/`) for every business rule; on gaps STOP and ask with a proposed default.

---

## STEP 46 — P8.1 Notifications  (effort: high)
**SCOPE:** `src/notifications/**` (new), entity `notification_reads(notificationId, userId, readAt)` with PK on the pair, NEW migration, refactor of every existing `notifs.save`/direct creation into `NotificationsService.create()`, realtime, matrix, tests.
**Design:** a notification is visible to user U iff `targetUserId = U.id` OR (`targetRole = U.role` AND `targetDoctorId IS NULL`) OR (`targetDoctorId = U.doctorId`). Read state is **per user** (`notification_reads`), because role-targeted rows are shared by many users. The old `readAt` column becomes deprecated (stop writing it; leave it in place).
**Endpoints (authenticated, no extra perm):** `GET /notifications?unread=&type=&limit&cursor` (newest first), `GET /notifications/unread-count`, `PATCH /notifications/:id/read` (404 if not visible to the caller), `POST /notifications/read-all`.
**Central type registry** (`src/notifications/types.ts`): `patient_arrived, booking_new, waitlist_match, rx_new, rx_dispensed, lab_new, lab_done, lab_amended, low_stock, expiry_warning, visit_done, integrity_alert` with default audience, Arabic text template and the allowed payload keys (ids only). `create()` validates type and strips unknown payload keys. It emits realtime `notif:new` AFTER commit to the correct rooms (`user:<id>`, `role:<role>`, `doc:<id>`), never inside a transaction (pass the transaction's `afterCommit` callback list, or emit from the caller after commit — implement one consistent mechanism and document it).
**Tests:** visibility matrix (each role/doctor sees only theirs; a doctor never sees another doctor's `targetDoctorId`); read state is per user (two reception users); unread count; payload key stripping; realtime delivered to the right sockets and not to others; all previously inline notification creators still work (smoke suite unchanged).
**Commit:** `feat(notifications): step-46 notification service and API`

## STEP 47 — P8.2 Doctor templates  (effort: medium)
**SCOPE:** `src/templates/**`, entity `templates(id, kind 'dx'|'rx'|'fav', ownerDoctorId int null, shared bool, name ≤80, data jsonb, createdAt, updatedAt)`, NEW migration, matrix, tests.
**Rules:** doctors (`templates`, `templates.write`) manage their own; admin (`templates.shared`) manages shared ones (`shared=true`, `ownerDoctorId null`). `GET /templates?kind=` returns own + shared. Others' private templates -> 404. Doctors cannot edit/delete shared templates (403). `data` validated per kind with a strict schema (class-validator nested DTOs): `dx` = `{text ≤2000}`; `rx`/`fav` = `{items:[{medicineId, units, freq, days, note?}]}` ≤ 30 items, every `medicineId` must exist; total `data` size ≤ 20 KB. Unique name per owner and kind (409 `template_exists`).
**Tests:** CRUD per kind; validation failures; own/shared visibility; admin vs doctor rights; foreign private 404; reception/lab/pharmacist/purchasing 403.
**Commit:** `feat(templates): step-47 doctor and shared templates`

## STEP 48 — P8.3 Doctor tasks and notes  (effort: low)
**SCOPE:** `src/doctor-workspace/**`, entity `doctor_notes(id, doctorId, patientId null, text ≤2000, createdAt)`, NEW migration, matrix, tests.
**Endpoints (`@Perm('tasks')`: doctor only — verify against PERMS):** `GET/POST /me/tasks`, `PATCH /me/tasks/:id {text?, done?}`, `DELETE /me/tasks/:id`, `GET/POST /me/notes?patientId=`, `DELETE /me/notes/:id`. All strictly scoped to the caller's `doctorId`; other doctors' rows -> 404; admin has NO access. Limits: ≤ 200 open tasks, text ≤ 1000. A note with `patientId` requires the patient to be one of the doctor's patients (same scope rule as `/patients/:id`).
**Tests:** isolation between two doctors on every route; limits; patient-scope rule; admin/reception 403.
**Commit:** `feat(doctor): step-48 tasks and notes`

## STEP 49 — P8.4 Medical documents  (effort: high)
**SCOPE:** `src/documents/**`, entity `medical_documents(id, kind 'certificate'|'sick_leave'|'referral', visitId, patientId, doctorId, number varchar, data jsonb, issuedAt, voidedAt, voidReason)`, NEW migration, matrix, tests.
**Read the frontend docs feature first and cite exact fields per kind.**
**Endpoints:** `POST /visits/:id/documents` (`@Perm('visit.write')`, doctor owns visit; visit running or completed — cite), `GET /documents/:id` and `GET /documents/:id/print` (`@Perm('doc.print')`: admin, doctor own), `POST /documents/:id/void {reason}`.
**Rules:** per-kind strict validation (`sick_leave`: days 1–60, `fromDate` not more than 7 days in the past; `referral`: target clinic/doctor text ≤120 and reason ≤1000; `certificate`: purpose ≤300). **Numbering** `<PREFIX>-<YYYY>-<seq>` per kind per year using the gapless counter service (key `doc:<kind>:<year>`) inside the creating transaction. No edit and no delete; only void with reason (audited). Print data = clinic brand + doctor + patient (filtered by role) + document data + number + void marker. Audit `document.print`.
**Tests:** each kind; numbering gapless under 20 parallel creations; validation; void; foreign doctor 404; admin read/print; reception/pharmacist/lab/purchasing 403.
**Commit:** `feat(documents): step-49 medical documents`

## STEP 50 — P8.5 Patient timeline  (effort: high)
**SCOPE:** `src/timeline/**`, matrix, tests.
**Endpoint:** `GET /patients/:id/timeline?limit&cursor` (`@Perm('timeline')`: admin, doctor). Merge visits, prescriptions, lab requests, documents (and optionally invoices for admin) into one feed `{type, id, date, at, summary, ref}` ordered newest first. **Doctor scope:** the patient must be one of the doctor's patients (else 404) and, per the default decision, only entries from the doctor's OWN visits are returned. Summary fields pass through `filterFields('visit', role, …)`; no vitals/history for roles that must not see them.
**Pagination approach (must be correct, not approximate):** a single SQL `UNION ALL` of normalized rows `(type,id,at)` with the keyset condition `(at, type, id) < (:at, :type, :id)` and `ORDER BY at DESC, type DESC, id DESC LIMIT :n+1`; detail enrichment is a second batched query per type by ids (no N+1). Cursor opaque and validated.
**Tests:** ≥ 40 mixed entries across types paged by 7 -> every entry exactly once in correct order (ties on identical timestamps handled); doctor sees only own visits' entries; second doctor with a different relationship; admin sees all; foreign patient 404; reception/pharmacist/lab/purchasing 403; run `EXPLAIN` and include it.
**Commit:** `feat(timeline): step-50 patient timeline`

## STEP 51 — P9.1 Reports  (effort: high)
**SCOPE:** `src/reports/**`, NEW migration only if `EXPLAIN` demands an index, matrix, tests.
**Endpoints (`@Perm('reports')`: admin):** `GET /reports/revenue?from&to&groupBy=day|month|doctor|clinic|service`, `/reports/appointments?from&to&groupBy=day|doctor|status`, `/reports/top-medicines?from&to&limit`, `/reports/top-lab-tests?from&to&limit`, `/reports/receivables?asOf` (open invoices by age buckets 0–30/31–60/61–90/90+), `/reports/low-stock` (medicines + supplies). Range ≤ 366 days (400 `range_too_large`), `from<=to`, clinic-TZ day boundaries (`AT TIME ZONE`), money via `money.ts` rounding on the SQL result.
**Implementation rule:** SQL aggregation only. `service` grouping reads `invoices.items` with `jsonb_to_recordset` in a LATERAL join (T9). **Decision rule:** measure on ≥ 200k invoices in a throwaway DB; if any report exceeds 2 s p95, extract `invoice_items` into a real table via migration + backfill and re-measure; otherwise keep jsonb. Put the measurements in the report.
**Tests:** generated fixtures with hand-computed expected totals for every endpoint; each `groupBy`; the TZ boundary (23:30/00:30); totals equal the raw table sums (reconciliation test); voided expenses and refunds treated per step 18's rules; non-admin roles 403 (reception included).
**Commit:** `feat(reports): step-51 aggregate reports`

## STEP 52 — P9.2 Export  (effort: medium)
**SCOPE:** `src/reports/export/**`, `package.json` (you MAY add `exceljs`), matrix, tests.
**Endpoint:** `GET /reports/:name/export?format=csv|xlsx&…same params…` (`@Perm('reports')`). CSV streamed with a UTF-8 BOM (Arabic in Excel); XLSX via `exceljs` streaming writer. Hard cap 100,000 rows -> 413 `export_too_large`. **Spreadsheet-injection defense:** any cell starting with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'` (unit-tested, including Arabic text and negative numbers that are real numbers in numeric columns, which must NOT be altered). `Content-Disposition` filename is generated server-side from `name` + date only. Audit `report.export` (name, params, row count — never the data).
**Tests:** CSV header/BOM/escaping of commas, quotes, newlines; injection cases; numeric columns stay numeric in XLSX (read back with `exceljs`); cap enforced; audit row written; non-admin 403.
**Commit:** `feat(reports): step-52 csv and xlsx export`

## STEP 53 — P9.3 Comprehensive audit log  (effort: high)
**SCOPE:** `src/audit/**`, `src/common/permissions.ts` (new perm `audit` for admin + unit tests), NEW migration (immutability trigger), refactor of every ad-hoc `audit.save`, matrix, tests.
**Design:** one `AuditService.log(action, {userId, entity, entityId, meta})` with a TYPED action registry. Required actions: `auth.login_failed` (throttled: at most 1 row per username-hash per minute), `auth.refresh_reuse`, `user.role_change`, `user.disable`, `settings.update`, `patient.view`, `patient.card`, `visit.view`, `lab.report.view`, `lab.amend`, `rx.dispense`, `rx.cancel`, `rx.print`, `invoice.discount`, `invoice.close`, `invoice.reopen`, `refund.create`, `cash.close`, `document.print`, `report.export`, `medicine.price.update`, `import.run`. Meta is sanitized by an allowlist per action (ids, counts, reasons; **never** bodies, names, phones, tokens).
**Endpoint:** `GET /audit?userId&action&entity&entityId&from&to&limit&cursor` (`@Perm('audit')`: admin only).
**Immutability:** migration creates a trigger raising an exception on `UPDATE` and on `DELETE` of `audit_log` unless the session has `SET LOCAL app.audit_purge = 'on'` (used ONLY by the retention job in step 54). Document that triggers are invisible to `migration:check`.
**Tests:** each required action produces exactly one row in its flow; meta allowlist (inject forbidden keys, assert stripped); `UPDATE`/`DELETE` via direct SQL fail; login-failed throttling; admin-only read; pagination; no PII in any row of a full smoke run (scan all rows for the fixture patient names/phones).
**Commit:** `feat(audit): step-53 typed immutable audit log`

## STEP 54 — P9.4 Retention and archival  (effort: medium)
**SCOPE:** `src/retention/**`, `src/settings/**` (`retention` key), tests, `docs/retention.md`.
**Policy (settings `retention`, validated):** `notificationsDays 90`, `idempotencyHours 24`, `sessionsExpiredDays 7`, `integrityReportsDays 180`, `auditYears 7` (Q6 default). **Clinical records (patients, visits, rx, lab, invoices, payments, documents) are never deleted by this job.** Daily 03:00 clinic TZ job (advisory lock, `DISABLE_SCHEDULER`, idempotent, deletes in batches of 1000 to avoid long locks) purges only the non-clinical tables above; the audit purge sets `SET LOCAL app.audit_purge='on'` inside its own transaction and writes one summary audit row first. `GET /admin/retention` (`@Perm('users')`) returns last run and counts; `POST /admin/jobs/retention` manual trigger.
**Tests (direct DB inserts with old timestamps):** each table purged exactly past its window and not before; clinical tables untouched; audit purge works only through the job (direct delete still fails); batch behavior with > 2,500 rows; second run no-op; invalid policy (e.g. `auditYears: 0`, negative) rejected on `PUT /settings/retention`.
**Commit:** `feat(retention): step-54 non-clinical retention job`

## STEP 55 — P10.1 Object storage  (effort: high)
**SCOPE:** `src/storage/**`, entity `files(id uuid pk, ownerType, ownerId, mime, size, sha256, key, createdBy, createdAt, deletedAt)`, NEW migration, `docker-compose*.yml` (MinIO), `package.json` (you MAY add `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`), `.env.example`, tests.
**Design:** `StorageService` interface `{put(stream, meta), getStream(key), delete(key), signedUrl(key, ttlSeconds)}` with two drivers selected by `STORAGE_DRIVER=local|s3`. `local` writes under `STORAGE_DIR` (outside any served directory, mode 0600/0700, path built ONLY from the UUID key — no user-supplied path segments, assert no traversal) and serves via an authenticated streaming endpoint `GET /files/:id` that signs short-lived HMAC tokens instead of a URL to a path. `s3` uses presigned GET URLs (TTL ≤ 300 s). Keys are random UUIDs; original filenames are never stored or used. Every `files` row records `sha256` computed while streaming.
**Tests:** driver contract test run against both drivers (s3 only when `S3_TEST_ENDPOINT` is set; otherwise that part is reported `SKIPPED (no MinIO)` loudly in the test output, never as a pass); traversal attempts (`../`, absolute paths, null bytes) rejected; expired and tampered signed tokens rejected; deleted file not retrievable; `sha256` matches.
**Commit:** `feat(storage): step-55 storage service with local and s3 drivers`

## STEP 56 — P10.2 Image upload  (effort: high)
**SCOPE:** `src/patients/photo/**`, `src/settings/logo.*`, `package.json` (you MAY add `sharp` and `@types/multer`), matrix, tests.
**Endpoints:** `PUT /patients/:id/photo` (`@Perm('patients.write')`, multipart field `file`, limit 2 MB, one file), `GET /patients/:id/photo` (returns `{url, expiresAt}`; roles allowed per `FIELD_ACCESS` `img`: admin, reception, doctor-scoped), `DELETE /patients/:id/photo`; `PUT /settings/brand/logo` (`@Perm('manage')`) replacing the data-URL logo from step 9.
**Rules:** detect the REAL type from magic bytes (PNG/JPEG/WebP only); SVG, GIF, HEIC, PDF and anything else -> 415 `unsupported_media`. Decode and **re-encode with `sharp`** to WebP, strip all metadata/EXIF, cap dimensions at 512×512 (logo 512×512 too), reject decompression bombs (`limitInputPixels`). Store through `StorageService`; the patient row gets `imgFileId`. Replacing deletes the previous object. Audit `patient.photo.update`. Multipart size violations -> 413 envelope.
**Tests:** valid PNG/JPEG/WebP accepted; polyglot (valid image header + trailing script), SVG with script, renamed `.exe` as `.png`, 3 MB file, 20000×20000-pixel bomb all rejected; EXIF GPS removed (read back with `sharp.metadata()`); role matrix incl. doctor of another patient 404; reception writes, lab/pharmacist/purchasing 403.
**Commit:** `feat(files): step-56 sanitized image upload`

## STEP 57 — P10.3 Migrate legacy data-URL images  (effort: medium)
**SCOPE:** `scripts/migrate-patient-images.mjs` (new), NEW migration (`patients.imgFileId` if not present), `GET /patients/:id/photo` legacy fallback, tests, `docs/image-migration.md`.
**Script rules:** connects with `DATABASE_URL`; processes rows where `img <> ''` and `imgFileId IS NULL`, in batches of 100, **resumable and idempotent**; for each row decode the data URL, run it through the SAME sanitizing pipeline as step 56 (reject-and-report anything invalid, never crash the batch), store via `StorageService`, verify by re-reading and comparing `sha256`, then set `imgFileId` in a transaction. **It never clears or drops `img`** (a later, human-approved migration does). Flags `--dry-run`, `--limit`, `--report=<file>`. Final report: migrated / skipped-invalid / already-done counts.
**API:** `GET /patients/:id/photo` serves `imgFileId` if set, else (legacy) returns the old data URL inline until the human drops it.
**Tests:** fixture DB with valid, corrupt, oversized and SVG data URLs; dry-run changes nothing; real run migrates valid ones, reports invalid ones; second run is a no-op; interrupted run (kill after N rows) resumes correctly; `img` untouched.
**Commit:** `feat(files): step-57 legacy image migration script`

## STEP 58 — P10.4 Malware scanning  (effort: high)
**SCOPE:** `src/storage/scan/**`, `docker-compose*.yml` (clamav), `.env.example`, tests.
**Design:** implement the clamd **INSTREAM** protocol natively with `node:net` (no dependency): send `zINSTREAM\0`, then chunks each prefixed by a 4-byte big-endian length, terminated by a zero-length chunk; parse `stream: OK` / `<sig> FOUND`. A `ScanService.scan(buffer|stream)` is called by `StorageService.put` BEFORE persisting for every upload path. Policy: `SCAN_MODE=enforce|off`; in `enforce`, an infected file -> 422 `malware_detected` (audited, file never stored), and scanner unavailability -> 503 `scan_unavailable` (**fail-closed**). `NODE_ENV=production` refuses to start with `SCAN_MODE=off`.
**Tests:** unit tests for the protocol framing against a fake clamd TCP server (OK, FOUND, truncated response, timeout, connection refused); integration with the EICAR test string through the image upload path is rejected BEFORE sharp even runs (the EICAR file is a non-image so ordering must be: scan first, then type detection — assert the error code is `malware_detected`, not `unsupported_media`); scanner down -> 503; real clamd test only when `CLAMD_TEST_HOST` is set, else reported `SKIPPED`.
**Commit:** `feat(storage): step-58 clamd malware scanning`

---

## Final report after step 58
`.opencode/plans/steps-46-58.final.md` (≤ 60 lines): per step commit hash, tests added, deviations, open questions (Q6, Q7, timeline scope), and a list of every test that was `SKIPPED` because Docker/MinIO/ClamAV were unavailable (these are UNVERIFIED and the human must run them). Update `BACKEND_MASTER_PLAN.md` §9/§14 (P8, P9, P10). STOP.
