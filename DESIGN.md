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
