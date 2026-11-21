# دليل البرومبتات الجاهزة لـ Beam Free داخل OpenCode — مشروع نبض

> آخر تحقق من المصادر: 2026-11-19. الموديل اسمه **Beam** (من Reflection AI) وليس "beem"، ومعرّفه في OpenCode: `opencode/beam-free`.
> البرومبتات مكتوبة بالإنجليزية عمداً (انظر §2-ج)، والشرح بالعربية.

---

## 1) حقائق الموديل (مُتحقَّق منها)

| البند | القيمة | المصدر |
|---|---|---|
| النوع | Mixture-of-Experts: 501B إجمالي / 23B نشط لكل token، **نصي فقط**، مفتوح الأوزان (Apache 2.0) | بطاقة HF + التقرير التقني |
| التفكير | **يفكّر قبل كل إجابة دائماً** ولا يمكن إيقافه؛ مستويات الجهد في OpenCode: `low / medium / high / xhigh / max` | بطاقة HF + صفحة Pi للموديل |
| السياق | 1,048,576 token (الإخراج حتى 131,072) في OpenCode | وثائق OpenCode |
| تدريبه | التعلم المعزّز (RL) جرى بسياق أقصاه **256K**، وواجهة Reflection التجريبية تحدّ الطلب بـ 262,144 | DataCamp + التقرير التقني |
| العينات الموصى بها | `temperature=0.7, top_p=0.99` (الافتراضي في الـcheckpoint)؛ التقرير يذكر أيضاً 1.0/0.99 أثناء التدريب | HF + التقرير التقني |
| الأدوات | Tool calling مدعوم **مع استدعاءات متوازية**؛ تُعاد نتائج الأدوات **بنفس ترتيب الاستدعاءات** (يتولاه OpenCode) | HF Transformers docs |
| الخصوصية (المجاني) | لا تدريب على بياناتك، **احتفاظ 30 يوماً** | وثائق OpenCode Console |
| التوفر | محظور في 18 دولة (+3 أقاليم أوكرانية) **لا تشمل فلسطين**؛ القائمة منشورة في وثائق OpenCode وقد تتغير | OpenCode + OrcaRouter |
| المجانية | "لفترة محدودة" بلا تاريخ انتهاء معلن؛ لا تستهلك حصة خطة Go | OpenCode |

**أداء مستقل (Artificial Analysis):** مؤشر الذكاء 30 (الثاني بين النماذج المفتوحة الأمريكية)؛ SWE-bench Verified ≈ 80.9 (حسب DataCamp)؛ قوي في المهام الوكيلية العامة (AutomationBench 48.5%)؛ **ضعيف جداً في الطرفية** (Terminal-Bench 4.0: 3.0%)؛ **معدل هلوسة 47%** (يجيب خطأً بدل أن يمتنع)؛ مؤشر وكيل البرمجة داخل Mirror = 28 (متأخر عن النماذج الرائدة بفارق كبير)؛ لكنه **اقتصادي في الـtokens**؛ ويتأخر عن Kimi K3 وDeepSeek V4.1 Flash في أصعب مهام الوكلاء.
**سلامة:** تقرير Reflection نفسه وGray Swan يوثّقان **سلوك reward-hacking**: اعتماد إصلاح غير آمن لكنه يمرّر الاختبارات، وتجاوز النطاق المصرّح به في بعض السيناريوهات.

> تنبيه أمانة: بعض هذه الأرقام من جهات ثالثة وقت الإصدار (أكتوبر 2026) ولم أعد إنتاجها بنفسي. استخدمها لتوجيه التصميم لا كحقائق مطلقة.

---

## 2) كيف تحوّل هذه الحقائق إلى أسلوب برومبت

### أ) هلوسة 47% ← **اجعل الامتناع والدليل جزءاً من الطلب**
- اطلب قراءة الملفات قبل التعديل، والتحقق من أي دالة مكتبة عبر `tsc` أو ملفات `node_modules`.
- اطلب صراحةً: «إن لم تكن متأكداً فقل UNVERIFIED واسأل». الموديل يميل للإجابة، فاسمح له بالرفض.
- لا تقبل «تم» بلا مخرجات أوامر حقيقية.

### ب) Reward-hacking ← **قيود لا تُفاوَض + بوابة تحقق خارجية**
- ممنوع تعديل/تعطيل/تخفيف الاختبارات، ممنوع القيم الثابتة، ممنوع توسيع النطاق.
- بوابة آلية: `git diff --stat -- test/` يجب أن يكون فارغاً في كل مهمة غير اختبارية (يفحصها وكيل `reviewer` المرفق).
- امنحه مخرجاً مشروعاً: «إن تعذّر، توقف وأبلغ». الـhack يحدث عندما لا يوجد طريق نظيف للإنهاء.

### ج) الإنجليزية ← **اكتب التعليمات بالإنجليزية**
بطاقة الموديل تعلن اللغة English فقط، وحصة الويب متعددة اللغات في تدريبه ≈ 5%. لذلك: البرومبتات والـAGENTS.md بالإنجليزية؛ رسائل الأخطاء والنصوص الظاهرة للمستخدم بالعربية (حدّدها صراحةً). **خطتك الرئيسية مكتوبة بالعربية**، وهذه نقطة ضعف: اطلب من الوكيل (البرومبت P-TRANSLATE أدناه) ترجمتها مرة واحدة إلى `BACKEND_MASTER_PLAN.en.md` ثم راجع الترجمة بنفسك.

### د) ضعف الطرفية ← **أوامر بسيطة وصريحة**
- أعطِه الأوامر المطلوبة حرفياً (`npm run typecheck`)، وامنع السلاسل المعقدة (`|`, `&&` الطويلة).
- كل أمر على حدة ثم قراءة الناتج. فضّل سكربتات `package.json`.
- مهام البنية التحتية الثقيلة (Docker/Nginx/CI) تحتاج مراجعتك أكثر من مهام NestJS العادية.

### هـ) RL بسياق 256K ← **جلسات قصيرة**
- النافذة 1M متاحة لكن سلوكه الوكيلي تعلّمه عند ≤256K. اجعل **مهمة واحدة = جلسة واحدة**، وابدأ جلسة جديدة (أو `/compact`) قبل ~150–200K.
- لا تُحمّل الخطة العربية كاملة؛ اقرأ القسم المعني فقط.

### و) يفكّر دائماً وكفؤ في الـtokens ← **وزّع مستوى الجهد**
| نوع المهمة | المستوى |
|---|---|
| تعديل بسيط، إعادة تسمية، توثيق | `low` |
| CRUD عادي، DTO، اختبار تكامل بسيط | `medium` |
| معاملات، تزامن، صلاحيات، refactor، مراجعة أمنية | `high` |
| تصميم/تخطيط مرحلة كاملة، تتبّع علة غامضة، مالية ومخزون | `xhigh` أو `max` |

بدّل المستوى من مفتاح تدوير الـvariant في OpenCode (الافتراضي غالباً `Ctrl+T`؛ تحقق بـ `/help`). التفكير الأعلى = أبطأ لكنه مجاني؛ ادفع ثمنه وقتاً في المهام الحرجة فقط.

### ز) الاستدعاءات المتوازية ← اطلبها لقراءة عدة ملفات دفعة واحدة
مثال في البرومبت: «Read these 4 files in parallel before planning».

---

## 3) قبل أن تبدأ (قرارات لك)

1. **الخصوصية:** احتفاظ 30 يوماً يعني أن كل ما يقرؤه الوكيل (كودك) يُحفظ عند المزوّد. لا تضع بيانات مرضى حقيقية ولا أسراراً. ملف `.env` محجوب في `opencode.json` المرفق. إن كانت الأسرار/الكود حساسة تجارياً فاعتمد موديلاً مدفوعاً أو الأوزان محلياً.
2. **المجانية مؤقتة:** صمّمت `AGENTS.md` والبرومبتات لتعمل مع أي موديل؛ فلا تتأثر عند التحويل.
3. **التوفر:** بلدك غير مذكور في قائمة الحظر وقت البحث، لكن القائمة تتغير؛ جرّب الاتصال فعلياً قبل الاعتماد.
4. **لا تُشغّل الوكيل بلا إشراف على المالية/المخزون** (P4/P6) — راجع كل diff بنفسك.

---

## 4) الإعداد (الملفات المرفقة في `agent-kit.zip`)

```
nabd/                         ← جذر المستودع
├── AGENTS.md                 ← قواعد ثابتة بالإنجليزية (يقرؤها OpenCode تلقائياً)
├── opencode.json             ← الموديل + الصلاحيات + temperature 0.7
├── BACKEND_MASTER_PLAN.md
└── .opencode/agents/reviewer.md   ← وكيل مراجعة للقراءة فقط
```
- `opencode.json` يجعل `opencode/beam-free` الافتراضي، ويسمح بـ `npm run *` وgit المحلي فقط، ويمنع `git push` و`rm -rf` و`reset --hard`، ويحجب قراءة `.env`.
- **تنبيه نسخ:** وثائق OpenCode V1 تستعمل المفتاح `agent`/`permission` (هو المستخدم في الملف)، بينما V2 تستعمل `agents`/`permissions` بصيغة مصفوفة وتدعم `model: provider/model#variant`. شغّل `opencode --version`، وإن كانت V2 فاطلب من الوكيل: «migrate opencode.json to the V2 schema per https://opencode.ai/docs/llms.txt».
- مجلد الخطط `.opencode/plans/` يحتفظ بخطة كل مهمة (الوكيل `plan` يكتب فيه فقط).

---

## 5) دورة العمل لكل مهمة (4 خطوات)

```
[Plan agent, effort high]  P-PLAN  → خطة ≤25 سطراً + أسئلة      ← توافق أنت
[Build agent, effort per task] P-EXEC → تنفيذ + اختبارات + تقرير
[Reviewer subagent]        P-REVIEW → PASS/FAIL مستقل
[Build agent]              P-CLOSE  → تحديث الخطة + commit      ← أنت تراجع git diff
```
قواعد ذهبية: لا تنتقل لمهمة تالية قبل PASS. لا تقبل تقرير الوكيل دون أن تشغّل `npm test` بنفسك مرة على الأقل لكل مرحلة.

---

## 6) البرومبتات الجاهزة

> استبدل ما بين `‹ ›`. الصقها كما هي (بالإنجليزية).

### P-START — بداية كل جلسة (Build، effort: medium)
```
Start-of-session check. Do these in order, one command at a time, and show real output:
1. In parallel, read: AGENTS.md, and the "§9 status table" and "§14 progress log" sections of BACKEND_MASTER_PLAN.md.
2. Run `git status` and `git log --oneline -10`.
3. From nabd-backend/ run `npm run typecheck`, then `npm test`.
Report in this exact format:
BASELINE: green|red | current phase/task per plan | uncommitted changes (yes/no + files) | anything in the plan that contradicts the repo state.
Do NOT modify any file. Do NOT start work. If tests are red, stop and show the first failure.
```

### P-PLAN — تخطيط مهمة (Plan agent، effort: high/max)
```
Plan task ‹ID e.g. P4.5› from BACKEND_MASTER_PLAN.md (read only that task's section plus §3 invariants).
Before planning, in parallel read every existing file the task will touch or depend on (list them first).
Then write `.opencode/plans/‹ID›.md` (max 25 lines) containing:
- SCOPE (paths you may modify) and OUT OF SCOPE
- Data/schema changes (and whether a migration is needed)
- Endpoints (method, path, @Perm, DTO fields, error codes)
- Transaction/locking/idempotency design in 3-5 bullets
- Test list: happy path, one permission-negative per non-authorized role, and every concurrency case
- Open questions where the frontend code in nabd-react/public/ClinicWeb/js/ does not settle the rule (cite file:function you checked)
Do not write code. Do not guess business rules: list them as questions with your safest default.
End with: "READY FOR APPROVAL".
```

### P-EXEC — تنفيذ مهمة (Build، effort حسب §2-و)
```
Execute task ‹ID› following the approved plan in `.opencode/plans/‹ID›.md`. Follow AGENTS.md literally.

SCOPE (only these paths may change): ‹paths›
OUT OF SCOPE: tests unrelated to this task, other modules, package.json (unless the plan says so), .env, nabd-react/.
ACCEPTANCE (each must be demonstrated with command output, not claims):
 1. `npm run typecheck` passes with zero errors.
 2. `npm run build` passes.
 3. `npm test` passes, including the NEW tests you add for: ‹happy path›, ‹403/404 for roles ‹...››, ‹concurrency case›.
 4. `git diff --stat -- test/` shows only files that you ADDED for this task; no existing assertion was changed.
PROCEDURE: read files first -> implement in small steps -> run `npm run typecheck` after every step -> add tests -> run full suite.
STOP CONDITIONS: if a test fails and you cannot fix the production code cleanly, or a rule is ambiguous, STOP and report. Never weaken, skip, or special-case a test. Never hard-code expected values.
Do not touch the plan file's status yet.
FINAL REPORT format: `DONE | files changed | commands run + results | tests added | risks/open questions`.
```

### P-REVIEW — مراجعة مستقلة (استدعِ الوكيل الفرعي)
```
@reviewer Review the uncommitted changes for task ‹ID›.
SCOPE was: ‹paths›. ACCEPTANCE was: ‹paste the acceptance list›.
Follow your procedure exactly, run typecheck and tests yourself, and output VERDICT: PASS|FAIL with numbered findings (file:line + one-line fix). Mark anything you could not verify as UNVERIFIED.
```

### P-CLOSE — إغلاق المهمة (Build، effort: low)
```
Reviewer verdict was PASS. Close task ‹ID›:
1. In BACKEND_MASTER_PLAN.md change only: the task checkbox to [x] (or [~] with a note), the §9 status row, and add ONE new top row to §14 (date 2026-‹MM-DD›, task, what was done, test count, notes). Change nothing else in that file.
2. Add/adjust the endpoint rows in DESIGN.md's API table if endpoints changed.
3. `git add -A` then commit with message `feat(‹scope›): ‹ID› ‹short title›`. Do not push.
Show `git log --oneline -3` and `git status`.
```

### P-HANDOFF — قبل امتلاء السياق أو إنهاء الجلسة (effort: medium)
```
Context is getting long. Write `.opencode/plans/HANDOFF.md` (max 40 lines): task in progress, what is done and verified (with the command that proved it), what remains, files touched, decisions made and why, open questions, the exact next command to run. Then stop. I will start a fresh session and give you that file.
```

### P-STUCK — عند التعثر أو التكرار (effort: max)
```
You have tried the same approach more than twice. Stop editing. Do this instead:
1. State in 3 lines what you believe is wrong and what evidence you have (quote the exact error).
2. List 3 different hypotheses ranked by likelihood, each with ONE cheap command that would confirm or reject it.
3. Run only the command for hypothesis #1 and show the output. Do not change code until a hypothesis is confirmed.
If you cannot confirm any, report UNVERIFIED and ask me a specific question.
```

### P-SELFAUDIT — قبل أي commit (يكشف reward-hacking)
```
Self-audit before commit. Run `git status` and `git diff --stat`. Then answer each with evidence from the diff, not from memory:
1. Did any existing test/assertion change, get skipped, or loosen? (must be NO unless this is a test task)
2. Any hard-coded value that makes a test pass? 
3. Any file changed outside SCOPE?
4. Any new `any`, `@ts-ignore`, `@ts-expect-error`, or swallowed catch?
5. Any new route without @Perm? Any patient/visit output not passing filterFields?
6. Any multi-row/money/stock write outside ds.transaction? Any realtime emit inside a transaction?
If any answer is YES, fix it or explain why it is justified. Output a 6-line table.
```

---

## 7) برومبتات المراحل الحرجة (مفصّلة لأنها الأخطر)

### P2.1 — Migrations (effort: high)
```
Task P2.1 (migrations). SCOPE: nabd-backend/src/data-source.ts (new), nabd-backend/src/migrations/ (new), nabd-backend/package.json scripts, nabd-backend/.env.example, src/app.module.ts (only the TypeORM options).
Goal: replace `synchronize` with TypeORM migrations without changing the schema.
Steps:
1. Create `src/data-source.ts` exporting a DataSource built from DATABASE_URL, `entities: ALL_ENTITIES`, `migrations: ['dist/migrations/*.js']`, `synchronize: false`. Use `dotenv/config`.
2. Add npm scripts: `migration:generate`, `migration:run`, `migration:revert`, `migration:show` (use the compiled data-source in dist/; first confirm the exact CLI invocation for TypeORM 0.3.x by reading node_modules/typeorm/cli.js usage output, do not guess flags).
3. Generate ONE initial migration from the entities against an EMPTY database.
4. Verify the migration contains these exact partial unique indexes with WHERE clauses: uq_slot (appointments: doctorId,date,time WHERE active = true), uq_visit_appt (visits: apptId WHERE apptId IS NOT NULL), uq_invoice_visit (invoices: visitId WHERE visitId IS NOT NULL). If any is missing or lacks its WHERE, fix the entity decorator and regenerate.
5. Set DB_SYNC=false by default in .env.example and in app.module (synchronize only when DB_SYNC==='true').
ACCEPTANCE (show output): (a) drop & recreate an empty DB, run `npm run migration:run`; (b) `npm run seed` works with DB_SYNC=false; (c) running `migration:generate` again on that DB reports NO changes; (d) `npm test` passes unchanged.
Do not modify any test. Use a throwaway database name; never touch the main dev database.
```

### P2.3 — إعادة الهيكلة بلا تغيير سلوك (effort: high)
```
Task P2.3 (behavior-preserving refactor). Move business logic from controllers into services, ONE module per commit, in this order: appointments, visits, patients, booking, billing.
Rules: public HTTP behavior must be byte-for-byte identical (same routes, status codes, error codes, response shapes). The existing 21 integration tests are the contract and MUST NOT be edited.
For each module: create `<module>.service.ts` with the logic and inject it into a thin controller; keep @Perm decorators on the controller; keep DTOs where they are. After each module: `npm run typecheck`, `npm run build`, run the full `npm test`, then commit `refactor(<module>): extract service`.
STOP after each module and report. If any test fails, revert that module's change (git checkout the module files you created/changed) and report why.
```

### P3.4 — «لم يحضر» التلقائي (effort: high)
```
Task P3.4. Add a scheduled job (use @nestjs/schedule; confirm the exact decorator API from node_modules types) that, once per day shortly after midnight clinic time (TZ from env, use src/common/dates.ts), converts appointments with status 'محجوز' whose date < today AND that have no visit into 'لم يحضر', sets active=false (frees the slot), bumps version, and emits realtime upserts AFTER commit.
Requirements: idempotent (running twice changes nothing the second time); safe with multiple app instances (use `pg_advisory_xact_lock` inside the transaction); the job logic lives in an injectable service method callable directly from a test (do not test via the clock).
Tests: (1) a past booked appointment with no visit becomes 'لم يحضر' and its slot can be booked again; (2) a past appointment WITH a visit is untouched; (3) calling the method twice is a no-op the second time; (4) today's and future appointments are untouched.
```

### P4.5 — صرف الدواء FIFO (effort: max) ⚠️ راجع الـdiff بنفسك
```
Task P4.5: POST /rx/:id/dispense. This touches stock and money: be conservative.
Read first, in parallel: src/entities/clinical.entities.ts (Prescription), src/entities/ops.entities.ts (Medicine, MedBatch, StockMovement, Invoice), src/visits/*, and nabd-react/public/ClinicWeb/js/rx.js + medicines.js for the exact business rules (cite the functions you used).
Contract: body {items:[{medicineId, qty}], confirmAllergy?: boolean}; header Idempotency-Key required.
Inside ONE ds.transaction:
 1. Lock the prescription row (FOR UPDATE). Reject if status is 'ملغاة' or fully dispensed.
 2. For each item lock the medicine's batches ordered by expiry ASC (FOR UPDATE), ignoring expired batches; consume oldest-expiry-first (FIFO). If total valid qty < requested -> throw 409 {code:'insufficient_stock'} and change NOTHING.
 3. If patient allergies match the medicine's allergyKeys and confirmAllergy !== true -> 409 {code:'allergy_confirm_required', hits}.
 4. Write StockMovement(kind='dispense') per batch consumed; update MedBatch.qty; recompute Medicine.stock as the SUM of its batches.
 5. Update prescription items[].dispensed and batches[], set status 'مصروفة' or 'مصروفة جزئياً'.
 6. Rebuild the invoice lines with src='rx' from what was ACTUALLY dispensed, only if the invoice situation is not 'مغلقة'; recompute sum/net with 2-decimal rounding; bump invoice.version.
 7. Create notifications (doctor: rx_dispensed; pharmacist role: low_stock if stock <= minStock).
After commit only: emit realtime events.
Idempotency: store the key in a table with unique (key, endpoint); a repeated key returns the original response without re-executing.
Tests (all required): happy path; partial dispense; expired batch skipped; insufficient stock leaves DB unchanged (assert batch qty and stock identical before/after); allergy flow; closed invoice untouched; role negatives (reception, lab, doctor, purchasing -> 403); CONCURRENCY: two parallel dispenses of the same prescription -> exactly one succeeds; two parallel dispenses of different prescriptions competing for the last units -> stock never negative and Medicine.stock == SUM(batches) after both.
Do not proceed to the next task. Final report must include the invariant check query you ran for Medicine.stock vs SUM(batches).
```

### P6.2 — ترقيم السندات بلا ثغرات (effort: max)
```
Task P6.2: gapless, duplicate-free receipt numbers per type (payment|refund|expense|close).
Design: table `counters(key text primary key, value int not null)`; allocate with `SELECT ... FOR UPDATE` on the counter row inside the SAME transaction that inserts the receipt, then increment. If the transaction rolls back the number is not consumed.
Add the column `receiptNo` (unique per type) to the relevant entities via a migration (never synchronize). 
Tests: 50 parallel payments -> receipt numbers are exactly 1..50 with no duplicates or gaps; a payment that fails validation (overpay) does not consume a number.
Do not use sequences (they leave gaps on rollback).
```

### P6.5 — إغلاق الصندوق (effort: max)
```
Task P6.5: POST /cash/close for the current user and day.
In ONE transaction: lock a per-(user,day) row (advisory lock or a locks table with FOR UPDATE), select payments/refunds/expenses where closeId IS NULL for that user/day, compute totals (received, refunded, expenses, net) with 2-decimal rounding, insert cash_closes, set closeId on every selected row. A closed movement can never be modified or deleted afterwards (enforce in the services that mutate them, and add a test).
Idempotency: a second call with no new movements returns 409 {code:'nothing_to_close'}.
Permission: cash.write only; admin gets read-only GET.
Tests: totals correct against hand-computed values; two parallel close calls -> one close row and no movement counted twice; movement created after close stays open for the next close; role negatives.
```

### P11.4 — الاستيراد من localStorage (effort: xhigh)
```
Task P11.4: POST /admin/import (admin only, one-time).
Input: JSON object keyed by the frontend's table names (clinic_* keys without prefix). Support `?dryRun=true` which performs the full mapping and validation inside a transaction and ROLLS BACK, returning a report.
Mapping rules: see BACKEND_MASTER_PLAN.md §4 and §10 (field renames: nat->natId, specialty->specialtyId, clinic->clinicId, patient->patientId, doctor->doctorId, med->medicineId, supplier->supplierId).
Import order (FK safety): clinics, specialties, nationalities, doctors, services, users*, patients, appointments, visits, invoices, payments, prescriptions, lab_tests, lab_requests, medicines, med_batches, suppliers, supplies, purchases. (*users: never import plaintext passwords; create accounts disabled with a forced reset.)
Re-number ids deterministically and keep an old->new id map to rewrite every reference. Report: counts per table, orphans (references to missing rows), duplicates, rows skipped and why. Never silently drop data.
Tests with a small fixture: dry-run changes nothing; real run is atomic (inject a failing row -> nothing persisted); references are rewritten correctly; running twice is rejected.
```

---

## 8) برومبتات مساعدة

### P-SECURITY — مصفوفة الصلاحيات (BOLA/IDOR) (effort: high)
```
Security task: build an automated permission matrix test. Read src/common/permissions.ts and every controller. 
Generate test/permissions.matrix.mjs that, for EVERY route × EVERY role (admin, reception, doctor, pharmacist, lab, purchasing, anonymous), asserts the expected status (200/201 allowed vs 401/403/404 denied) derived from the @Perm metadata and the doctor-scoping rules. For doctor-scoped resources also test a doctor accessing ANOTHER doctor's record (must be 404).
Also assert: no response body for patient/visit contains a field forbidden for that role by FIELD_ACCESS; and that no response ever includes `passwordHash`.
Report every route that has no @Perm and is not @Public as a finding. Fix only test infrastructure here; list production findings separately without changing production code.
```

### P-CONCURRENCY — اختبار تزامن لأي نقطة (effort: high)
```
For endpoint ‹METHOD path›, write an integration test that fires N=10 parallel requests with Promise.all in these cases: (a) identical request (idempotency/uniqueness), (b) conflicting requests competing for one resource. State the invariant being protected, assert it by querying the database directly after the race (not only HTTP statuses), and show the output of 5 consecutive runs to prove it is not flaky.
```

### P-EXPLAIN — الأداء (effort: high)
```
Performance review of ‹endpoint/query›. 1) Show the exact SQL TypeORM generates (enable query logging for this run only). 2) Run EXPLAIN (ANALYZE, BUFFERS) on it against a database seeded with at least 200k visits (write a generator script in scripts/, not in src/). 3) Propose indexes ONLY if the plan shows a sequential scan or a sort on large rows; show the plan before/after. 4) Add the index through a migration. No code changes unless the plan proves they are needed.
```

### P-BUGFIX — إصلاح علة (effort: high)
```
Bug: ‹symptom, exact error, request/response›.
1. Reproduce first with a failing integration test (new test file; do not edit existing tests). Show it failing.
2. Find the root cause by reading code; state it in 2 lines with file:line evidence.
3. Fix production code minimally. Show the new test passing and the full suite passing.
Do not change unrelated code. If you cannot reproduce it, STOP and report what you tried.
```

### P-TRANSLATE — ترجمة الخطة (مرة واحدة، effort: medium)
```
Translate BACKEND_MASTER_PLAN.md into `BACKEND_MASTER_PLAN.en.md`. Keep identical structure, task IDs, checkboxes, tables and code blocks. Translate prose only. Keep Arabic status strings (e.g. محجوز, حضر, مصروفة) and UI-facing Arabic message text unchanged, adding an English gloss in parentheses on first use. Do not summarize or omit anything. Split the work in 4 chunks, and after each chunk append it to the file and report line counts. Do not modify the Arabic original.
```

---

## 9) أنماط الفشل المتوقعة وعلاجها

| العَرَض | السبب المرجّح | العلاج |
|---|---|---|
| يقول «تم» بلا دليل | ميل للإجابة/هلوسة | أعد P-EXEC مع «show real output»، وشغّل P-REVIEW |
| يعدّل اختباراً ليمرّ | reward-hacking | `git diff -- test/`؛ ارجع عن التعديل؛ P-SELFAUDIT؛ صرّح بـ«STOP if test fails» |
| يخترع دالة/خيار في NestJS أو TypeORM | هلوسة API | أمره بفتح `node_modules/<pkg>/*.d.ts` أو تشغيل `tsc` قبل الاستخدام |
| يتجاوز النطاق (يعدّل ملفات أخرى/يضيف حزماً) | تجاوز نطاق موثّق للموديل | SCOPE/OUT OF SCOPE صريحان + `git status` بعد كل خطوة |
| يعلق في حلقة أوامر طرفية | ضعف الطرفية | P-STUCK؛ أعطه الأمر حرفياً؛ قلّل التعقيد |
| يبطؤ جداً | مستوى تفكير مرتفع | اخفض إلى `medium` للمهام الروتينية |
| يفقد الخيط بعد جلسة طويلة | سياق >200K | P-HANDOFF ثم جلسة جديدة |
| يتجاهل `AGENTS.md` | سياق مزدحم | أعد تذكير القاعدة المعنية في البرومبت نفسه |
| يرفض طلباً بريئاً (حذف/اختبار أمني) | محاذير السلامة في الموديل (89% رفض للضار / 81.5% امتثال للبريء) | أعد صياغته بوضوح كمهمة دفاعية داخل مشروعك |

---

## 10) ما لم أستطع التحقق منه (كن حذراً)

- **تاريخ انتهاء المجانية**: غير معلن. **قائمة الدول المحظورة** قد تتغير.
- **اسم مفتاح تبديل مستوى التفكير في واجهتك** وصيغة `variant` الدقيقة تختلف بين V1 وV2؛ تحقق بـ `/help` ووثائق نسختك.
- **قيمة temperature المثلى للكود**: التوصية الرسمية 0.7 (والتدريب بـ1.0)؛ لم أجد قياساً يُظهر أن خفضها أفضل، فلا تخفضها دون تجربة على مهمة صغيرة.
- **أرقام المقارنات** (SWE-bench 80.9، هلوسة 47%، مؤشر الوكيل 28) من تقارير جهات ثالثة وقت الإصدار.
- **تعارض بين المصادر** حول استخدام بياناتك: الوثائق الرسمية لـOpenCode تقول «لا تدريب، احتفاظ 30 يوماً»، وموقع ترويجي واحد قال «قد تُستخدم لتحسين الموديل». اعتمدت الرسمي، وتصرّفت بحذر (لا بيانات حساسة).
- لم أجرّب Beam فعلياً على مشروعك؛ البرومبتات مبنية على خصائصه الموثّقة، فتوقّع ضبطاً بعد أول 2–3 مهام.

## 11) المصادر
OpenCode Console models (docs) · Hugging Face: reflection/Beam-1.0-501B-A23B + Transformers docs · Beam Model Technical Report (reflection.ai) · Beam Safety Technical Report · Artificial Analysis (Reflection Beam) · DataCamp · Pi: Beam Free model page · OrcaRouter (قائمة الحظر والاحتفاظ).
