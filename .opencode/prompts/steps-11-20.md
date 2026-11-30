# STEPS 11–20 SPEC (P3.3–P3.10, P4.1, P4.2) — Nabd backend

Place at `.opencode/prompts/steps-11-20.md`. Read `AGENTS.md` first. AGENTS.md invariants win over this file.

## 0. How to run this spec

**Precondition:** `.opencode/plans/steps-01-10.state.md` shows steps 1–10 all DONE, and `npm test`, `npm run lint`, `npm run format:check`, `npm run migration:check` are green on a clean checkout. If not, STOP and report — do not start step 11.

**Execute exactly ONE step per turn, in order 11 → 20. After each step STOP and wait for the human to say `NEXT`.**
State file: `.opencode/plans/steps-11-20.state.md` — same table format as before (`step | title | status | commit | notes`). Update it only as the last action of a step.

### Gate (all must pass with real output before a step is DONE)
1. `npm run typecheck`, `npm run build`, `npm run lint`, `npm run format:check` — clean.
2. `npm test` (unit + integration on a fresh DB via the runner) — green.
3. `npm run migration:check` — no drift (every schema change in this spec ships as a NEW migration; never edit earlier migrations).
4. `git diff --stat -- test/smoke.mjs` empty. Existing files in `test/integration/` are not edited unless the step says so; new behavior = new test files.
5. `@reviewer` with the step's SCOPE + ACCEPTANCE -> `VERDICT: PASS` (max 2 fix rounds, then STOP and report).
6. One commit per step: `<type>(<scope>): step-NN <title>`. Never push.
7. Report: `DONE | step | files changed | commands + results | tests added | risks/open questions`.

### Rules that apply to every step
- **Frontend is the behavioral reference.** Before implementing business rules, locate the relevant frontend code with `grep -rl` under `nabd-react/public/ClinicWeb/js/` (do NOT assume file names) and cite `file:function` for each rule you rely on. If the frontend contradicts this spec, STOP and ask with both citations.
- **Inspect before editing.** Steps 1–10 changed the code (services extracted, error envelope, refresh tokens, settings, pagination). Read the CURRENT files; do not rely on any earlier description of them.
- **Errors:** use the unified envelope and the catalog in `src/common/errors.ts`; add each new code there with an Arabic message. Statuses: validation 400, rule violation 409 (or 422 where stated), permission 403, other-doctor/hidden resource 404.
- **Realtime:** emit after commit only. Extend the AUDIENCE map in the realtime gateway only as each step says.
- **Tests:** each new integration file is self-contained, uses `test/helpers.mjs`, unique people/phones, and a calendar-day offset in the range 12–27 days ahead (non-Friday) that no other test file uses (grep first). Each must include role-negative checks for every role that must NOT have access, plus a concurrency case where the step says so. Tests needing PAST dates or rows the API forbids create them through the DB (see step 12: the runner exports `TEST_DATABASE_URL`).
- **Dependencies:** add only packages the step names. Otherwise STOP and ask.
- **Seeds** must stay idempotent. DESIGN.md API table updated for every endpoint added.
- **Unknown business rule -> ask, with a proposed default.** Never invent one silently.

---

## STEP 11 — P3.3 Duplicate-patient detection  (effort: high)
**Goal:** the receptionist is warned before creating a duplicate patient; no race can create two without an explicit override.
**SCOPE:** `src/patients/**`, `src/common/text.ts` (move the pure functions `norm`/`normPhone` here from the booking module and re-export/import them from the new location), `src/booking/**` (import path + use of the new columns only), a NEW migration, `src/entities/core.entities.ts` (Patient columns), unit + integration tests, `DESIGN.md`.
**Schema:** add to `patients`: `mobileNorm varchar(9) null` (last 9 digits of the normalized phone, null if < 7 digits) and `nameNorm text not null default ''` (output of `norm(name)`), with indexes on `mobileNorm` and on `(nameNorm, birth)`. The migration backfills existing rows: `mobileNorm` can be done in SQL, `nameNorm` must be computed with the TypeScript `norm()` — implement the backfill inside the migration `up()` using the query runner in batches of 1000 and keep it idempotent. Both columns are maintained by the service on every create/update (and by public booking). They are internal: never returned by the API, never accepted from clients.
**Rules**
- STRONG duplicate: same `mobileNorm` AND same `nameNorm`; or same `nameNorm` AND same non-empty `birth`.
- POSSIBLE (informational only, never blocks): same `mobileNorm` with a different name (shared family phone).
- `POST /patients`: if STRONG candidates exist and `?force=true` is absent -> 409 `duplicate_patient` with `details.candidates` (max 5: `{id, name, mobile, birth}`, passed through `filterFields` for the caller's role) and `details.possible` count. With `force=true` create anyway. `force` is honored only for roles holding `patients.write`.
- `PATCH /patients/:id`: apply the same check when `name`, `mobile` or `birth` changes, excluding the record itself.
- `GET /patients/duplicates?name=&mobile=&birth=` (`@Perm('patients.write')`) for live checks; returns `{strong:[...], possible:[...]}` (max 5 each, field-filtered).
- **Race safety:** inside the creating transaction take `pg_advisory_xact_lock(hashtext(<mobileNorm or nameNorm>))` BEFORE the duplicate query, so two concurrent identical creates cannot both pass the check.
- Public booking keeps its exact contract and still links to an existing patient with the same normalized name + phone, now via `mobileNorm` + `nameNorm` instead of the ad-hoc regex query. Behavior must not change.
**Tests**
- Unit: `norm`/`normPhone` (move existing expectations; add Arabic-Indic digits, `+970`/`00970`/leading 0 variants all collapsing to the same 9 digits).
- Integration (`test/integration/patients.duplicates.mjs`): strong dup -> 409 with candidates; same phone/different name -> 201 (possible only); `force=true` -> 201; edit that makes a record collide -> 409; doctor/lab/pharmacist/purchasing cannot create (403); 6 concurrent identical creates without force -> exactly one 201, five 409, one DB row (assert via `GET /patients?q=`); candidates for a reception caller contain no field outside FIELD_ACCESS; migration backfill covered by a unit-level test of the backfill function.
**Commit:** `feat(patients): step-11 duplicate detection`

## STEP 12 — P3.4 Automatic "no-show"  (effort: high)
**Goal:** appointments booked in the past with no visit become `لم يحضر` and free their slot, once a day, safely under multiple instances.
**SCOPE:** `src/appointments/no-show.service.ts` (new), `src/admin/` (new minimal controller), `src/app.module.ts`, `package.json` (you MAY add `@nestjs/schedule`), `scripts/test-integration.mjs` (export `TEST_DATABASE_URL` to test files), `test/integration/no-show.mjs`, `test/helpers.mjs` (add a tiny `pg` query helper), `DESIGN.md`.
**Requirements**
1. Service method `run(now?: Date)` does ONE transaction: take `pg_try_advisory_xact_lock(<constant key>)` (if not acquired, return `{skipped:true}`); select appointments with `status='محجوز' AND date < today(clinic TZ) AND NOT EXISTS (visit with that apptId)`; update them to `لم يحضر`, `active=false`, `version=version+1`; return `{changed:n, ids:[...]}`. Use `todayStr()` from `common/dates.ts`. After commit emit one realtime `appointments` upsert per changed row and write one `audit_log` row `appointments.no_show.run` with the count.
2. Idempotent: second run changes nothing. Appointments in status `حضر` (arrived) that never started a visit are NOT touched — report that as an open question to the human (what should happen to them?).
3. Schedule with `@nestjs/schedule` once daily at 00:10 clinic time (confirm the exact `@Cron` options for the installed version from its type definitions; the time zone comes from env `TZ`). `ScheduleModule` must be disabled when `DISABLE_SCHEDULER=1` (the test runner sets it so tests are deterministic).
4. Manual trigger: `POST /api/admin/jobs/no-show` guarded by `@Perm('users')` (admin only) returning the service result — for operations and for tests.
**Tests (`test/integration/no-show.mjs`, using direct DB inserts for past rows):** past `محجوز` without visit -> becomes `لم يحضر` and the same slot can then be booked again via the API; past `محجوز` WITH a visit untouched; past `حضر` untouched; today's and future untouched; second trigger returns `changed:0`; non-admin roles get 403; 5 concurrent triggers -> total changed across responses equals the number of seeded rows exactly (no double counting).
**Commit:** `feat(appointments): step-12 nightly no-show job`

## STEP 13 — P3.5 Online bookings workflow  (effort: medium)
**SCOPE:** `src/appointments/**`, `src/patients/**` (only if needed), `test/integration/online-bookings.mjs`, `DESIGN.md`.
**Requirements**
1. Locate the frontend page/script for online bookings and the "arrive" flow; cite the rule that an online booking with an incomplete patient file cannot be marked arrived (open question Q4 in the master plan; default = blocked). If the frontend does NOT enforce it, STOP and ask.
2. `GET /appointments` gains filters `source` (`staff|online`, else 400 `bad_source`) and `regStatus` (`complete|incomplete`, else 400 `bad_reg_status`; implemented with a join on patients; ignored for doctor role; works in legacy-array and paginated modes). Keep doctor scoping.
3. `GET /appointments/by-ref/:ref` (`@Perm('appointments')`, reception/admin only): exact match on `bookingRef` (uppercase-normalized; ref charset from the booking module), returns the appointment + `{patientName, patientMobile, regStatus}` filtered by role; 404 if absent. Rate-limited like other read endpoints (no oracle for enumeration: add a stricter throttle of 30/min).
4. Status change to `حضر` for an `online` appointment whose patient has `regStatus='incomplete'` -> 409 `patient_incomplete` (details: `patientId`). Staff-created appointments and complete patients are unaffected. Completing the file is the existing `PATCH /patients/:id`.
5. When reception completes the registration (patient becomes `complete`), emit the usual patients upsert; no new event types.
**Tests:** public booking creates an online+incomplete appointment; arrive -> 409 `patient_incomplete`; PATCH patient with name/birth/gender/mobile -> arrive succeeds; filters return exactly the expected sets; `by-ref` found/not-found, doctor role 403, ref in lowercase works; smoke's staff-created flow still arrives normally.
**Commit:** `feat(appointments): step-13 online booking workflow`

## STEP 14 — P3.6 Waitlist  (effort: medium)
**SCOPE:** `src/waitlist/**` (new), `src/entities/ops.entities.ts` or a new entity file, a NEW migration, `src/appointments/**` (hook only), `src/app.module.ts`, tests, `DESIGN.md`.
**Entity `waitlist`:** `id, patientId, doctorId null, dateFrom date, dateTo date, period null|'morning'|'evening', note text<=300, status 'waiting'|'notified'|'booked'|'cancelled' (default waiting), notifiedAppointmentSlot jsonb null, createdBy int, createdAt`. Derive exact fields from the frontend waitlist feature (cite it); adjust names to match if it differs.
**Endpoints (all `@Perm('appointments.write')`):** `GET /waitlist?status=`, `POST /waitlist`, `PATCH /waitlist/:id` (note/range/period/status transitions: waiting->cancelled, notified->waiting|booked|cancelled, waiting->booked), `DELETE /waitlist/:id` (only while `waiting`). Validate patient/doctor exist, `dateFrom<=dateTo`, range within the booking window, no duplicate active entry for the same patient+doctor+overlapping range (409 `waitlist_duplicate`).
**Hook:** when a slot becomes free — appointment cancelled, marked no-show, or moved away from its slot — find the FIRST matching `waiting` entry (FIFO by `createdAt`; doctor equals or null; date within range; period matches the slot time; slot passes `SlotsService.isValidSlot`), set it to `notified` storing `{doctorId,date,time}`, create a `notifications` row for the reception role (`type:'waitlist_match'`, payload with entry id and slot) and emit realtime `waitlist:match` to `role:reception` AFTER the transaction commits. Never auto-book. One freed slot notifies at most one entry; a slot that is immediately re-booked before the human acts is detected when reception tries to book (existing `slot_taken`).
**Tests:** CRUD + validation; duplicate rejection; cancel an appointment -> exactly one matching entry becomes `notified` and a notification exists; FIFO order respected with two matching entries; period mismatch not matched; no-show job (step 12 trigger) also notifies; doctor/lab/pharmacist/purchasing get 403; admin read-only -> 403 on writes (admin lacks `appointments.write`).
**Commit:** `feat(waitlist): step-14 waitlist and slot-freed matching`

## STEP 15 — P3.7 Live queue  (effort: high)
**SCOPE:** `src/queue/**` (new), `src/appointments/**` (arrival timestamp), `src/visits/**` (emit only), `src/entities/clinical.entities.ts`, a NEW migration, realtime gateway (new event only), tests, `DESIGN.md`.
**Prerequisite finding:** appointments have no arrival time, so order of arrival cannot be derived. Add `arrivedAt timestamptz null` to `appointments`, set it inside the same transaction as the status change to `حضر` (never overwritten on re-set), backfill nothing.
**Requirements**
1. Read the frontend queue screen and cite what it displays (ticket numbers? doctor columns? names?). Implement ONLY what it uses. If it shows ticket numbers, add `ticketNo int null` allocated at arrival as `max(ticketNo)+1` per clinic day under `pg_advisory_xact_lock(hashtext('ticket:'||date))`, unique per date via a partial unique index; if it does not, skip tickets and say so in the report.
2. `GET /queue/today` (`@Perm('queue')`: admin, reception). Per active doctor: `{doctorId, doctorName, now: {apptId, firstName}|null, waiting:[{apptId, firstName, ticketNo?, arrivedAt, time}] ordered by arrivedAt ASC then time ASC, booked:[...count only], done: n}`. `now` = the doctor's visit with status `جارٍ`. **Privacy:** only the patient's FIRST name (first whitespace-separated token) appears; no mobile, no full name, no ids of patients.
3. Emit `queue:update {doctorId}` to `role:reception` and `role:admin` after commit whenever an appointment becomes `حضر`, a visit starts, finishes or reopens, or an arrived appointment is cancelled.
4. Doctor role cannot read the queue (403) — doctors use their own "my day" data.
**Tests:** arrival order respected even when scheduled times differ; `now` reflects a running visit; finished visit leaves the queue; first-name-only assertion (response body must not contain the family name used in the test patient); concurrent arrivals of 5 patients with tickets (if implemented) -> unique consecutive tickets; role negatives; a connected reception socket receives `queue:update`.
**Commit:** `feat(queue): step-15 live queue with arrival ordering`

## STEP 16 — P3.8 Doctor status rights + visit fee by id  (effort: medium)
**SCOPE:** `src/appointments/**`, `src/settings/**`, `src/visits/**`, `src/seed/run-seed.ts`, a NEW migration (data backfill), tests, `DESIGN.md`.
**Part A — doctor status transitions (open question Q2).**
1. Read the frontend (my-day / appointments) and cite exactly which status changes a doctor can perform. Today the backend allows the doctor only `حضر -> تم`.
2. Move the rules into `src/appointments/transitions.ts` as a data table `ALLOWED[role][from] = to[]` with unit tests covering every role×from×to combination. Set the doctor row to what the frontend demonstrably allows; if the frontend shows nothing beyond `تم`, keep the current behavior. Never widen beyond evidence.
**Part B — visit fee by service id (debt D6).**
1. New setting key `billing` with `{ visitServiceId: number }`. `GET /settings/billing` (authenticated), `PUT /settings/billing` (`@Perm('manage')`) validating the service exists (400 `service_not_found`).
2. `visits.start` reads the fee from that service. If the setting is missing -> 409 `visit_service_not_configured` (no silent fallback to name matching, no fee of 0).
3. Migration backfill: if a service named `كشف` exists and `billing` is unset, set it. `run-seed.ts` must set it too so the unchanged smoke suite still passes on a freshly seeded DB.
**Tests:** transition table unit tests; integration: reception cannot PUT billing (403), admin can; invalid service id 400; start-visit uses the configured service price (change the price/service and verify the auto-invoice amount); unset -> 409 (test via a runner-created second DB state or by deleting the setting row directly and restoring it); smoke unchanged.
**Commit:** `feat(appointments,settings): step-16 transition table and visit fee by service id`

## STEP 17 — P3.9 Printable slip & patient card data  (effort: low)
**SCOPE:** `src/appointments/**`, `src/patients/**`, tests, `DESIGN.md`. JSON only (the frontend prints).
**Endpoints**
- `GET /appointments/:id/slip` (`@Perm('appointments')`): `{ clinic:{name,logo}, appointment:{id,date,time,status,bookingRef?,ticketNo?}, doctor:{name,specialty,clinic}, patient:<filterFields(patient, role)> }`. Doctor role: only own appointments, else 404. Reception/admin: any.
- `GET /patients/:id/card` (`@Perm('patients')`): the patient card data with role-filtered fields, plus up to 5 upcoming active appointments. Doctor scoping as in `GET /patients/:id`. Writes `audit_log` `patient.card`.
No new tables. No PDF generation.
**Tests:** field filtering per role (reception sees address; doctor does not); other doctor -> 404; clinic brand present; no `passwordHash`/internal norm columns in any payload; slip for a cancelled appointment still returns with status shown.
**Commit:** `feat(print): step-17 slip and card data endpoints`

## STEP 18 — P3.10 Daily summary  (effort: high)
**SCOPE:** `src/reports/**` (new), `src/app.module.ts`, tests, `DESIGN.md`, possibly one NEW migration for an index if `EXPLAIN` demands it.
**Endpoint:** `GET /reports/daily?date=YYYY-MM-DD` (`@Perm('cash','reports')`; default today in clinic TZ; invalid date 400; future dates allowed but return zeros). Response:
```
{ date,
  appointments:{ total, byStatus:{...every ApptStatus...}, online, staff },
  visits:{ started, completed },
  billing:{ invoices, billed, discounts, collected, refunded, expenses, netCash, outstanding },
  payments:{ byMethod:{ 'نقد':n, ... } },
  byDoctor:[{ doctorId, doctorName, appointments, completed, billed }] }
```
**Rules:** money rounded to 2 decimals; `collected` = sum of payments whose `createdAt` falls on that CLINIC day (convert with `AT TIME ZONE` using env TZ — never UTC day boundaries); `outstanding` = sum of positive `net` on invoices with `dateKey = date`; `billed` = sum of `sum`; use SQL aggregation (no loading rows into memory). Refunds/expenses have no API yet (steps in P6): the query must still read the tables so the numbers appear when those features land.
**Tests (use direct DB inserts for payments/refunds/expenses with controlled timestamps):** hand-computed expected totals; a payment at 23:30 clinic time vs 00:30 next day lands on the correct day (this is the timezone test — it must fail if UTC were used); empty day -> zeros with all status keys present; per-doctor breakdown sums equal the totals; admin and reception allowed, doctor/pharmacist/lab/purchasing 403; run `EXPLAIN` on the aggregation with ≥ 50k generated rows in a throwaway DB and include the plan in the report (add an index only if it shows a sequential scan on a large table).
**Commit:** `feat(reports): step-18 daily summary`

## STEP 19 — P4.1 Medicines catalog  (effort: medium)
**SCOPE:** `src/pharmacy/**` (new), `src/entities/ops.entities.ts` (Medicine columns), a NEW migration, `src/app.module.ts`, tests, `DESIGN.md`.
**Read first and cite:** the frontend medicines page rules (cards for low/expiring/expired, fields, validations).
**Schema:** add `medicines.identityKey varchar not null` = `norm(name)|norm(strength)|norm(form)` computed by the service (backfill in the migration in TypeScript, batched), with a PARTIAL unique index declared in the entity decorator: `uq_medicine_identity (identityKey) WHERE active = true`. Do NOT create expression indexes by hand — they cause `migration:check` drift. Add a setting `pharmacy` `{ expiryWarnDays: 90 }` (seeded; default if missing).
**Endpoints**
- `GET /medicines?q=&active=&lowStock=&expiringSoon=&expired=&limit=&cursor=` (`@Perm('medicines')`: admin, pharmacist). Same keyset pagination envelope as appointments (opt-in or always — choose always-envelope since this endpoint is new). Each item adds computed flags: `lowStock` (`stock <= minStock`), `expiringSoon` (any batch with `qty>0` expiring within `expiryWarnDays` and not yet expired), `expired` (any batch with `qty>0` and `expiry < today`), computed by SQL subqueries, not in memory.
- `GET /medicines/summary` -> `{ total, active, lowStock, expiringSoon, expired }`.
- `POST /medicines`, `PATCH /medicines/:id` (`@Perm('medicines.write')`: pharmacist only). Writable: `name, strength, form, price (0–100000, 2 decimals), minStock (int ≥0), allergyKeys, active`. `stock` is read-only and any attempt to send it is rejected by the whitelist.
- No hard delete. Deactivate via `active=false`. Reactivation re-checks identity uniqueness.
**Rules:** duplicate active identity -> 409 `medicine_exists`. Price changes write `audit_log` `medicine.price.update` with old and new values. Trim and length-limit all strings.
**Tests:** CRUD; identity uniqueness incl. Arabic normalization variants and case; deactivated medicine frees the identity; flags computed correctly with directly inserted batches (expired / expiring / healthy / zero-qty expired batch must NOT flag); filters and pagination; `stock` rejected; role negatives (reception, doctor, lab, purchasing 403; admin read-only: GET ok, POST/PATCH 403); concurrent creates of the same identity -> one 201, rest 409.
**Commit:** `feat(pharmacy): step-19 medicines catalog`

## STEP 20 — P4.2 Receive stock (batches) + idempotency foundation  (effort: xhigh)
**This touches stock. Be conservative; the human reviews the diff line by line.**
**SCOPE:** `src/pharmacy/**`, `src/common/idempotency/**` (new), `src/entities/ops.entities.ts` (add `IdempotencyKey`), a NEW migration, `scripts/check-stock-invariant.mjs` (new), tests, `DESIGN.md`.
**Idempotency foundation (reused by P4.5 and P6):** table `idempotency_keys(id, key varchar(80), endpoint varchar(120), userId int, requestHash char(64), responseStatus int null, responseBody jsonb null, createdAt, expiresAt)` with UNIQUE `(key, endpoint, userId)`. Service `IdempotencyService.run(tx, {key, endpoint, userId, payload}, fn)` executed INSIDE the operation's transaction: `INSERT ... ON CONFLICT DO NOTHING RETURNING id`. If a row was inserted, run `fn`, store status+body in that row, return. If not (conflict; Postgres makes concurrent inserters wait for the first to commit), read the stored row: same `requestHash` -> replay the stored response; different hash -> 422 `idempotency_key_reuse`. Keys must match `/^[A-Za-z0-9_-]{8,80}$/` else 400 `bad_idempotency_key`. TTL 24h with a cleanup method (not scheduled yet).
**Endpoints (`@Perm('medicines.write')` unless noted)**
- `POST /medicines/:id/batches` body `{lot (≤60), expiry (YYYY-MM-DD, must be > today clinic TZ else 400 `expired_batch`), qty (int 1–1,000,000), note?}`; header `Idempotency-Key` optional here.
  In ONE transaction: lock the medicine row `FOR UPDATE`; if a batch with the same `(medicineId, lot, expiry)` exists, lock it and add the qty, else insert a new batch; insert `stock_movements(kind='receive', qty, refId=batchId, userId)`; set `medicines.stock = (SELECT COALESCE(SUM(qty),0) FROM med_batches WHERE medicineId=:id)`; return `{medicine, batch}`. Inactive medicine -> 409 `medicine_inactive`.
- `GET /medicines/:id/batches` (`@Perm('medicines')`): batches ordered by expiry ASC, zero-qty last, each with `expired` flag.
- `GET /medicines/:id/movements?limit&cursor` (`@Perm('medicines')`): keyset-paginated, newest first.
- No endpoint to edit or delete a batch's quantity here (adjustments belong to a later step).
**Invariant tooling:** `scripts/check-stock-invariant.mjs` connects with `DATABASE_URL`, lists every medicine where `stock <> SUM(batches.qty)` and every batch with negative qty, exits non-zero if any. Add a DB `CHECK (qty >= 0)` on `med_batches` and `CHECK (stock >= 0)` on `medicines` through the migration.
**Tests (all required):** happy path updates stock and writes one movement; same lot+expiry merges (one batch row, summed qty, two movements); expired expiry rejected; qty bounds; inactive medicine rejected; role negatives (reception, doctor, lab, purchasing, anonymous); admin read-only. **Concurrency:** 10 parallel receives for the same medicine and lot -> final batch qty equals the sum, `medicines.stock` equals the sum of all batches, exactly 10 movements; 10 parallel receives for the same medicine with DIFFERENT lots -> same invariants; 5 parallel requests with the SAME `Idempotency-Key` and payload -> exactly one movement and identical responses; same key + different payload -> 422 `idempotency_key_reuse`. After the concurrency tests run `scripts/check-stock-invariant.mjs` against the test DB and require exit code 0 (the runner exposes `TEST_DATABASE_URL`).
**Report must include** the output of the invariant script and the exact SQL of the stock recomputation.
**Commit:** `feat(pharmacy): step-20 batch receiving with idempotency`

---

## Final report after step 20
Write `.opencode/plans/steps-11-20.final.md` (max 60 lines): per step — commit hash, tests added, deviations from this spec with reasons, open questions for the human (collect them all: arrived-but-never-started appointments, doctor transition rights, ticket numbers, etc.). Then update `BACKEND_MASTER_PLAN.md` §9/§14 and mark P3.3–P3.10, P4.1, P4.2 as `[x]` ONLY if their gates truly passed (otherwise `[~]` with a note). Then STOP.
