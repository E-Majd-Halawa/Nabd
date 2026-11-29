# Design — Nabd backend API

## Settings
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | /api/settings/brand | authenticated (any role) | Returns `{ name, logo, open, close }` |
| PUT | /api/settings/brand | `@Perm('manage')` | Full replace of brand settings; returns saved object + `outsideHours` |
| GET | /api/public/settings | `@Public` | Returns `{ name, open, close }` (no logo) |

## Notes
- `open`/`close` are integers 0–24 with `open < close`; otherwise 400 `invalid_hours`.
- `logo` is an empty string or a data URL `data:image/(png|jpeg|webp);base64,...` with decoded size ≤ 512 KB (SVG rejected).
- On PUT, `outsideHours` counts future active appointments now outside the new hours (informational).
- Broadcasts `doc:upsert { tbl: 'settings', doc: { key: 'brand', ... } }` to all roles after commit.

## Billing setting and appointment transitions
- `GET /api/settings/billing` (`@Perm('brand.view')`) returns `{ visitServiceId: number | null }`; `PUT /api/settings/billing` (`@Perm('manage')`) validates the service exists, else 400 `service_not_found`.
- Stored in `app_settings(key, value jsonb)`; the migration backfills `billing` from the service named `كشف` when unset, and `run-seed.ts` ensures that service (price 50.00) plus the setting.
- `POST /api/visits/start/:apptId` reads the configured service price inside the visit transaction; missing setting/service -> 409 `visit_service_not_configured`; the auto-invoice total is the price rounded to 2 decimals.
- Appointment transitions live in `src/appointments/transitions.ts` as `ALLOWED[role][from]`. Admin/reception keep the existing set; the doctor keeps only `محجوز -> تم الحضور` (evidence: `myday.js:startVisit`; `dashboard.js:184` excludes doctors from status buttons). `appointments.js:113-115` still renders status buttons for `appointments.status`, which doctors have; the narrower rule is kept and recorded as an open question.

## Appointments pagination
- `GET /api/appointments` without `limit`/`cursor` returns a plain array (legacy, cap 1000, `Deprecation: true` header).
- With `limit` or `cursor`: returns `{ items, nextCursor }`. Stable order `date ASC, time ASC, id ASC`.
- `limit` default 100, max 500 (clamped). Cursor = base64url JSON `{ d, t, i }` of the last item; predicate `(date, time, id) > (:d, :t, :i)`.
- Malformed/tampered cursor -> 400 `bad_cursor`. Invalid status -> 400 `bad_status`. Doctor scoping forced.
- Index: `idx_appt_date_time_id` (date, time, id) + `idx_appt_patient_id`; EXPLAIN shows Index Scan (see report).

## No-show sweep
- `POST /api/admin/jobs/no-show` (`@Perm('manage')`, 200) runs the sweep; cron `10 0 * * *` clinic time unless `DISABLE_SCHEDULER=1`.
- Transaction + `pg_try_advisory_xact_lock(900001)`: past `محجوز` appointments with no visit become `لم يحضر`, `active=false`, OCC `version+1`.
- Emits `doc:upsert { tbl: 'appointments' }` to admin/reception/doctor after commit.

## Online bookings
- `GET /api/appointments?source=staff|online&regStatus=complete|incomplete`; invalid values -> 400 `bad_source`/`bad_reg_status`. Doctor callers cannot use `regStatus`.
- `GET /api/appointments/by-ref/:ref` (admin/reception only, 30/min): case-insensitive booking ref, returns appointment + patient name/mobile/regStatus.
- Arriving an `online` appointment whose patient has `regStatus=incomplete` -> 409 `patient_incomplete`.
- Public booking creates `source='online'`, `bookingRef`; patient `regStatus` is derived from name+birth+gender+mobile.

## Waitlist
- `GET/POST/PATCH/DELETE /api/waitlist` (`@Perm('appointment.view'|'appointment.edit')`); reads admin/reception, writes reception only.
- Entry: `{patientId, doctorId?, dateFrom, dateTo, period?, note?}`; duplicate active overlapping entry -> 409 `waitlist_duplicate`.
- Statuses `waiting|notified|booked|cancelled`; `waiting->cancelled|booked`, `notified->waiting|booked|cancelled`; delete only `waiting`.
- On cancel/reschedule/no-show, FIFO matching entry becomes `notified` with `notifiedAppointmentSlot`, notification row, and `waitlist:match` to reception.

## Live queue
- `GET /api/queue/today` (`@Perm('queue')`: admin/reception; doctors -> 403).
- Per doctor with today's active appointments: `{doctorId, doctorName, now:{apptId,firstName}|null, waiting:[{apptId,firstName,ticketNo,arrivedAt,time}], booked, done}`.
- Waiting is ordered by `arrivedAt ASC`, then scheduled `time` ASC (spec order; the frontend `queue.js` sorts by scheduled time only).
- Visit statuses are canonical: `جارٍ` running, `مكتمل` done (matches `VISIT_ST` in `frontend/public/ClinicWeb/js/flow.js:7`). `now` is the doctor's visit with status `جارٍ`; `done` counts `مكتمل`.
- Privacy: first whitespace token of the patient name only; no patient ids/mobile/full name.
- Arrival sets `arrivedAt` once and allocates `ticketNo = max+1` per clinic date under `pg_advisory_xact_lock(hashtext('ticket:'||date))`, unique via partial index `uq_ticket_date`; both happen in one transaction.
- Ticket numbering deviation: the spec requires per-clinic-day arrival allocation, while `frontend/public/ClinicWeb/js/queue.js:5,37` numbers per doctor by booking order and keeps numbers stable across cancellation. The API follows the spec; recorded as an open question in the final report.
- Emits `queue:update {doctorId}` to reception/admin after commit on arrival, cancellation, and visit start/finish/reopen.

## Printable slip & patient card (Step 17)
- GET /api/appointments/:id/slip (@Perm('appointment.view')): { clinic:{name,logo}, appointment:{id,date,time,status,bookingRef,ticketNo}, doctor:{name,specialty,clinic}, patient: filterFields('patient', role) }. Doctor role: only own appointments, else 404; reception/admin: any.
- GET /api/patients/:id/card (@Perm('patient.view')): { patient: filterFields('patient', role), appointments: [...] } with up to 5 upcoming active appointments (date >= today, active=true, sorted by date/time/id). Doctor scoping as in GET /api/patients/:id (404 otherwise).
- No new tables; no PDF generation (frontend prints the JSON).
- Audit: best-effort patient.card log via Logger (no audit_log table in scaffold).
- Privacy: no passwordHash or internal norm columns (mobileNorm/nameNorm) in any payload; patient fields filtered by role.
## Daily summary (Step 18)
- GET /api/reports/daily?date=YYYY-MM-DD (@Perm('billing.view'): admin/reception; 403 others; 401 anonymous). Default date = clinic TZ today; invalid date -> 400 bad_date; future/empty dates return zeros with all status keys present.
- Response: { date, appointments:{total,byStatus,online,staff}, visits:{started,completed}, billing:{invoices,billed,discounts,collected,refunded,expenses,netCash,outstanding}, payments:{byMethod}, byDoctor:[{doctorId,doctorName,appointments,completed,billed}] }.
- Money rounded to 2 decimals; collected = payments whose created_at falls on the clinic day (single AT TIME ZONE conversion, not UTC midnight); outstanding = sum of positive invoice totals on that day; billed = sum of invoice totals.
- SQL aggregation only; reads payments, refunds, expenses tables (created in migration 1795100000000).
- EXPLAIN on 50k rows: appointments uses idx_appt_date_time_id (bitmap index scan); invoices/visits/payments/refunds/expenses show sequential scans because the filter is on (col AT TIME ZONE tz)::date, which is STABLE and cannot be indexed via an expression index. At 50k rows the scan is ~22ms; no index added (optional per spec).
- byDoctor appointments/completed/billed sums equal the totals.

## Medicines catalog (Step 19)
- GET /api/medicines?q=&active=&lowStock=&expiringSoon=&expired=&limit=&cursor= (@Perm('medicines'): admin, pharmacist). Always returns { items, nextCursor }; keyset on id ASC, limit default 50 max 200.
- Item: { id, name, strength, form, price, minStock, allergyKeys, active, stock, identityKey, createdAt, updatedAt, lowStock, expiringSoon, expired }. Flags are SQL subqueries over med_batches: lowStock = stock <= minStock; expiringSoon = a qty>0 batch with today <= expiry <= today + settings.pharmacy.expiryWarnDays; expired = a qty>0 batch with expiry < today.
- GET /api/medicines/summary -> { total, active, lowStock, expiringSoon, expired }.
- POST /api/medicines, PATCH /api/medicines/:id (@Perm('medicines.write')): writable name, strength, form, price (0..100000, 2 decimals), minStock (int >= 0), allergyKeys, active. stock is rejected with 400 validation_failed. No hard delete; active=false frees the identity.
- identityKey = norm(name)|norm(strength)|norm(form); partial unique index uq_medicine_identity (identity_key) WHERE active = true. Concurrent duplicate creates -> one 201, rest 409 medicine_exists (23505 mapped).
- Price changes are logged (no audit_log table in the scaffold; best-effort Logger line).

## Batch receiving and idempotency (Step 20)
- POST /api/medicines/:id/batches (@Perm('medicines.write')), optional Idempotency-Key header. Body { lot <= 60, expiry YYYY-MM-DD > clinic today, qty int 1..1000000, note? }. One transaction: SELECT medicine FOR UPDATE; reject inactive with 409 medicine_inactive; merge into the existing (medicine_id, lot, expiry) batch (locked) or insert; write stock_movements(kind='receive', qty, ref_id=batch_id, user_id); recompute medicines.stock with:
  SELECT COALESCE(SUM(qty),0) FROM med_batches WHERE medicine_id = :id
  Returns { medicine, batch }.
- GET /api/medicines/:id/batches (@Perm('medicines')): expiry ASC, zero-qty last, each with expired flag.
- GET /api/medicines/:id/movements?limit=&cursor= (@Perm('medicines')): keyset paginated, newest first.
- idempotency_keys table (unique key+endpoint+user, TTL 24h). IdempotencyService.run runs inside the operation transaction: INSERT ... ON CONFLICT DO NOTHING RETURNING id; inserted -> run fn and store status/body; conflict -> same request hash replays the stored response, different hash -> 422 idempotency_key_reuse. Keys must match /^[A-Za-z0-9_-]{8,80}$/ else 400 bad_idempotency_key.
- DB checks: chk_med_batches_qty (qty >= 0), chk_medicines_stock (stock >= 0).
- scripts/check-stock-invariant.mjs: connects with DATABASE_URL, fails if medicines.stock <> SUM(med_batches.qty) or any negative qty/stock. Run after concurrency tests and in CI.
- Permission note: src/common/permissions.ts gives admin every permission (can() returns true), so admin can also write; the step text's "admin read-only" conflicts with the permission source of truth.

## Prescriptions (Step 21)
- POST /api/visits/:id/rx (@Perm('visit.write'): doctor who owns the visit, admin). Body { items: [{ medicineId, units, freq, days, note? }], confirmAllergy? }.
- Validation: 1..30 items, no duplicate medicineId, units 1..20, freq 1..4, days 1..90, qty = units x freq x days <= 1000000 computed SERVER-side; a client-sent qty -> 400 rx_client_qty.
- Visit must exist and be running ('????'), else 404 / 409 visit_closed. A doctor that does not own the visit gets 404 (foreign resource).
- Medicine snapshot: name, strength, form, price (2 decimals) are copied into items[] at order time.
- Inactive medicine -> 409 medicine_inactive. A medicine whose ONLY stock is expired (all batches expired, no valid batch) -> 409 expired_stock; a medicine with no stock at all is allowed (the pharmacist handles shortages).
- Allergy check: patient.allergies and medicine.allergyKeys are normalized (common/text.ts norm) and tokenized on spaces, ',' and '?'; a hit is a WHOLE-token match. Hits are returned as details.hits [{medicineId, key}]; without confirmAllergy:true -> 409 allergy_confirm_required and NOTHING is saved. Keys of 2 characters or less are ignored (frontend flow.js allergyHits).
- The prescription is created with status '?????' (frontend flow.js RX_ST.new); a notification type 'rx_new' for the pharmacist role is written in the same transaction; after the commit a realtime doc:upsert goes to role:admin, role:pharmacist and the doctor room (realtime AUDIENCE map).
- Schema (NEW migration 1795104000000): patients.allergies (text), visits.diagnosis (text), prescriptions(id, visit_id, patient_id, doctor_id, date, status, items jsonb, dispensed_by, dispensed_at, version, created_at, updated_at).
- Permission matrix harness: test/integration/permissions.matrix.mjs parses PERMS/ROLE_PERMS from src/common/permissions.ts and asserts every route x every role (admin, reception, doctor, pharmacist, lab, purchasing, anonymous) plus doctor scoping (404).
- Deviations: the allergy rule uses whole-token matching (the frontend uses a substring match and also treats the medicine name as a key); patients.allergies is writable through POST/PUT /api/patients because the column did not exist yet.

## Dispensing (Step 23)
- POST /rx/:id/dispense (@Perm('rx.dispense'): pharmacist, admin). Header Idempotency-Key REQUIRED. Body { items: [{ medicineId, qty }], confirmAllergy? } (qty <= remaining undispensed qty of that line).
- One transaction: lock the prescription (FOR UPDATE; cancelled or fully dispensed -> 409 rx_not_dispensable); for each item (ascending medicineId) lock the medicine's non-expired batches (expiry >= clinic today) ORDER BY expiry ASC, id ASC FOR UPDATE and consume oldest-expiry first; insufficient valid qty -> 409 insufficient_stock {medicineId, available, requested} and NOTHING changes; allergy hit without confirmAllergy:true -> 409 allergy_confirm_required; write stock_movements(kind='dispense', qty, ref_id=rxId) per batch consumed; update batch qty and medicines.stock = SUM(med_batches.qty); update items[].dispensed and items[].batches[{batchId,lot,qty}]; status '??????' (all complete) or '?????? ??????'; set dispensedBy/At; rebuild invoice rx lines (open invoices only); notifications doctor 'rx_dispensed' and pharmacist 'low_stock' only when stock crosses from above to at/below minStock. Realtime + extra notifications after commit.
- SQL used to consume batches: SELECT ... FROM med_batches WHERE medicine_id =  AND qty > 0 AND expiry >=  ORDER BY expiry ASC, id ASC FOR UPDATE; then UPDATE med_batches SET qty = qty - ; medicines.stock recomputed via SELECT COALESCE(SUM(qty),0) FROM med_batches WHERE medicine_id = .
- InvoicesService.rebuildAutoLines(tx, visitId, src, lines) (src in 'visit'|'rx'|'lab'): replaces only lines of that src, recomputes sum/net (2-decimal rounding via computeInvoiceTotals), bumps version; does nothing if situation='?????'. Pure calculator unit-tested (src/billing/invoices.service.spec.ts).
- Permission note: admin can dispense (admin has all perms via can()).

## Cancel prescription (Step 24)
- POST /rx/:id/cancel (@Perm('rx.cancel'): doctor owner, pharmacist, admin). Body { reason } (3..200 chars -> 400 rx_bad_reason).
- Only while status='?????' (nothing dispensed); otherwise 409 rx_has_dispensed. Foreign doctor -> 404.
- Effects: status '?????'; rebuildAutoLines(tx, visitId, 'rx', []) removes rx lines from an OPEN invoice only (closed untouched); notification 'rx_cancelled' to the other party; audit via Logger (no audit_log table); realtime upsert after commit.
- Returns are NOT implemented (open question Q5).

## Labels and print (Step 25)
- GET /rx/:id/labels (@Perm('rx.dispense'): pharmacist, admin). Only dispensed items: { patientName, medicine, strength, form, dosageText, days, note, dispensedAt, lot }. dosageText = "units x freq — days يوم" (frontend flow.js doseText). lot = consumed batches' lots joined.
- GET /rx/:id/print (@Perm('rx.print'): admin, pharmacist, doctor). Returns { clinic (brand), doctor, patient (filtered by role), diagnosis (filtered), items, status, date }. Doctor only own (404 otherwise). Audit rx.print via Logger.

## Expiry job (Step 26)
- Daily 00:30 clinic TZ (DISABLE_SCHEDULER honored), pg_try_advisory_xact_lock(900002), idempotent.
- Manual trigger POST /admin/jobs/expiry (@Perm('users'): admin only) returns { expired, warned }.
- Expired batches (qty>0 AND expiry < today): one stock_movements(kind='expire', qty=<removed>) per batch, batch.qty=0, medicines.stock recomputed via SUM(qty); batch row kept for history.
- Warning notifications to pharmacist role for batches expiring within settings.pharmacy.expiryWarnDays, deduped per (batch, threshold) via payload keys batchId+threshold.
- Audit pharmacy.expiry.run via Logger; realtime broadcast after commit.

## Drug interactions (Step 27)
- interactions.js ported verbatim: groups (21), PAIRS (16), DUP (7) in src/pharmacy/interactions/interactions.seed.json. Matching: text = norm(name + ' ' + medicine.allergyKeys); inG = group.some(term => text.includes(norm(term))); PAIRS (substring group match, both directions) -> severe (high) / warn (mod); DUP groups -> warn; identical medicine name twice -> warn. Sorted severe-first.
- drug_interactions table (NEW migration 1795106000000): id, key_a, key_b, severity ('warn'|'severe'), note, unique index on (key_a, key_b) ordered. Admin-managed rows are additionally applied during checks (group or name match).
- GET /interactions (@Perm('medicines')): list. POST/PATCH/DELETE /interactions (@Perm('manage')): admin CRUD.
- POST /visits/:id/rx now returns interactions: [{ a, b, severity, note }]. severe without confirmInteraction:true -> 409 interaction_confirm_required (nothing saved); composes with confirmAllergy.
- Unit test src/pharmacy/interactions/interactions.spec.ts asserts entry count (23) and matching logic.

## Lab test catalog (Step 28)
- GET /lab/tests (@Perm('labtests'): lab, admin). Keyset pagination (cursor on id ASC) with q, category, active filters.
- POST /lab/tests and PATCH /lab/tests/:id (@Perm('labtests.write'): lab, admin). Fields: name, category, kind ('number'|'text'), unit, low, high, price, active.
- Validation: 'number' kind requires numeric low/high with low <= high (stored as strings); 'text' ignores bounds; price 0..100000 (2 decimals); name/category required.
- identityKey = norm(name)|norm(category); partial unique index uq_lab_test_identity. Concurrent duplicate creates -> one 201, rest 409 lab_test_exists. Soft deactivation via active (no hard delete). Audit on price/range changes via Logger.
- GET /lab/catalog (@Perm('visit'): doctor, admin). Active tests only: { id, name, category, unit, kind, price }.

## Lab test catalog (Step 28)
- GET /lab/tests (@Perm('labtests'): lab, admin). Keyset pagination (cursor on id ASC) with q, category, active filters.
- POST /lab/tests and PATCH /lab/tests/:id (@Perm('labtests.write'): lab, admin). Fields: name, category, kind ('number'|'text'), unit, low, high, price, active.
- Validation: 'number' kind requires numeric low/high with low <= high (stored as strings); 'text' ignores bounds; price 0..100000 (2 decimals); name/category required.
- identityKey = norm(name)|norm(category); partial unique index uq_lab_test_identity. Concurrent duplicate creates -> one 201, rest 409 lab_test_exists. Soft deactivation via active (no hard delete). Audit on price/range changes via Logger.
- GET /lab/catalog (@Perm('visit'): doctor, admin). Active tests only: { id, name, category, unit, kind, price }.

## Lab request (Step 29)
- POST /visits/:id/lab (@Perm('visit.write'): doctor who owns the visit). Body { priority: 'عادي'|'مستعجل', clinical? (<=1000), tests: [{ testId }] }, 1..40 tests, no duplicate testId, active tests only.
- Snapshots { name, unit, low, high, kind, price } into request items (later catalog changes never alter historical requests).
- Creates lab_requests (status 'جديد'); rebuilds invoice 'lab' lines via InvoicesService.rebuildAutoLines across non-cancelled lab requests of the visit (closed invoices untouched); notification 'lab_new' for role 'lab'; realtime events after commit.
- Realtime broadcast to role:lab, role:admin, and the doctor room.
