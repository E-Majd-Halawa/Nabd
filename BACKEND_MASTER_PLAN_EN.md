| Date | Phase/task | Work completed | Tests | Notes/decisions |
|---|---|---|---|---|
| 2026-12-20 | Phase D: Public site wired to API (Decision 7) | Wired public site to read from GET /api/public/settings; auto-hide empty sections (discover/tech/certificates/contact); map link from coordinates; removed pricing/packages/payment claims; kept hero card/ woman photo untouched | typecheck PASS; build PASS; unit 89/89 PASS; integration 43/43 files 1823/1823 PASS; frontend build PASS; visual CDP 6 viewports 0 errors | commit ee9a207: 2 files, Phase D only; MOBILE_FIX.md restored; no push; awaiting Phase E |\n# NABD — Backend Master Plan

> **Living document for the agent and engineer.** This is the single source of truth for the project's status. Read it in full at the start of every session and update it at the end of each task (task status + Progress Log §14).
> Last updated: 2026-11-19 · Version: v1 · Current phase: **P1 complete ← start P2**

---

## 0) Agent Workflow Protocol (Mandatory)

1. **Start the session** by reading this file, then `DESIGN.md`, then `git log -20`, and then run `npm run typecheck && npm test` to verify that the baseline is healthy before making any changes.
2. **Take one task (or one small phase) at a time**, in the order listed. Do not skip to a later phase before the previous phase's acceptance criteria have been met, except for tasks explicitly marked `[Independent]`.
3. **Definition of Done (DoD) for every task** — do not mark a task `[x]` unless all of the following are satisfied:
   - The code passes `tsc` with no errors, and input validation is performed through DTOs (`whitelist` + `forbidNonWhitelisted`).
   - Authorization is defined using `@Perm(...)` on every endpoint (no endpoint may be left without a guard except a justified `@Public()` endpoint).
   - An integration test covers the happy path, authorization (403/404), and a concurrency case, where applicable.
   - Add or update a migration if the schema changes.
   - Update the status table in §9, the Progress Log in §14, and the API table in `DESIGN.md`.
4. **Do not change the decisions in §3 (Invariants)** without documenting a new decision in §13 and waiting for the engineer's approval.
5. **Do not guess business rules**: the highest-priority source of truth is the current frontend behavior in `public/ClinicWeb/js/*` and `docs/ClinicWeb-README.txt`. If there is a conflict or ambiguity, write the question in §13 (Pending Decisions) and proceed with the safest option.
6. **Security first:** every endpoint that returns patient data must pass through `filterFields` and the appropriate role scope. Never log health data, passwords, or tokens.
7. Follow the commit message convention: `feat(rx): ...` · `fix(booking): ...` · `test(...)` · `docs(plan): ...`. Each task must have one or more commits; do not create one huge commit that mixes phases.

---

## 1) Product Goal and Scope

A multi-specialty clinic management system: a public booking website plus an operations dashboard for six roles (`admin, reception, doctor, pharmacist, lab, purchasing`). The goal is a **single reliable backend** that fully replaces `localStorage`, enforces authorization and privacy, prevents conflicts, and broadcasts real-time updates.

**Out of scope for now:** mobile app, integration with insurance or Ministry of Health systems, real electronic payments (payment gateway), and HL7/FHIR (to be considered later; see §12).

---

## 2) Verified Current State (Baseline)

### 2.1 Frontend (Business Rules Reference — do not modify in this workstream except within P11)
- `public/ClinicWeb/*.html + js/*.js`: approximately 40 pages read from and write to `localStorage` through `DB.get/insert/update/remove`, using `clinic_<table>` keys.
- `js/core/realtime.js` wraps writes to synchronize 8 tables with the legacy SQLite + Socket.io server (removed; superseded by `nabd-backend/`).
- Authentication is handled in the browser (`DEMO_USERS` is exposed) ← **insecure**.

### 2.2 Newly Built Backend (`nabd-backend/`) — 21/21 integration tests passing on PostgreSQL 16

| Module | Completed work |
|---|---|
| common | `permissions.ts` (`PERMS` + `FIELD_ACCESS`), `JwtAuthGuard` (checks user status and `tokenVersion` against the database), `PermissionsGuard`, `dates.ts` (clinic timezone), `isUnique` |
| auth | login (Throttle 8/min), `/auth/me`, bcrypt(12), dummy hashing to prevent account enumeration |
| users | CRUD, protection against removing the last admin, session invalidation when role/password changes or account is disabled |
| catalog | clinics/specialties/nationalities/services/doctors (`manage` writes) |
| patients | CRUD, doctor scope, `filterFields`, `patient.view` audit event, search/pagination |
| appointments | creation, rescheduling (OCC), status transitions via a transition table, available slots, `uq_slot` |
| booking | `POST /public/book`, `GET /public/doctors`, Throttle 6/10 min, limit of 3 appointments |
| visits | start/patch/finish/reopen, automatic invoice in a transaction, `uq_visit_appt` |
| billing | invoice list + `POST /invoices/:id/payments` (row lock) |
| realtime | authenticated Gateway, `role:*` and `doc:*` rooms, role-filtered broadcasts |
| entities | **30+ tables defined** (pharmacy, laboratory, cash, purchasing, notifications, tasks, audit) |

### 2.3 Known Technical Debt (must be resolved in the designated phases)

| # | Debt | Phase |
|---|---|---|
| D1 | No migrations (relies on `synchronize`) | **P2** |
| D2 | No CI or unit tests; integration tests require manual creation of a clean database | **P2** |
| D3 | Rate limiting and Socket.io broadcasts are stored in process memory (not suitable for multiple instances) | P12 |
| D4 | `GET /appointments` is capped at 1000 with no cursor pagination | P3 |
| D5 | No duplicate-patient check (name + phone) when staff create a patient | P3 |
| D6 | Examination service name is hard-coded as the string `'كشف'` | P3 |
| D7 | Patient images are stored as data URLs inside the table (700 KB limit) | P10 |
| D8 | No Refresh Token or single-device logout | P2 |
| D9 | Doctors are only allowed to transition an appointment to `تم`; the frontend may expect more (Decision §13-Q2) | P3 |
| D10 | No standardized API error format (inconsistent text codes) | **P2** |
| D11 | No audit log except for viewing a patient file | P9 |
| D12 | Statuses are stored as Arabic text (intentional for compatibility; see invariant T6) | — |

---

## 3) Architectural Invariants (Must Not Be Broken)

- **T1** NestJS 10 + TypeScript strict + PostgreSQL 16 + TypeORM 0.3. Tables use numeric `serial` primary keys (the frontend depends on numeric IDs).
- **T2** **Every operation that changes more than one row or affects money/inventory must run in a transaction** (`ds.transaction`), using `FOR UPDATE` on the contested row.
- **T3** **Uniqueness is enforced by PostgreSQL** (unique/partial index), not by an application-level check. The code catches `23505` and converts it to `409` with a clear code.
- **T4** **OCC** through a `version` column for contested entities (appointments, visits, invoices). Writes use `UPDATE … WHERE id AND version`. A conflict returns `409 {code:'stale', current}`.
- **T5** **Money:** `numeric(12,2)` + transformer to `number`; every calculation is rounded to two decimal places (`Math.round(x*100)/100`). No cumulative `float` arithmetic. Currency is fixed to shekels for now; add a currency field later if needed.
- **T6** Statuses and labels remain **in Arabic, exactly as in the frontend** (`محجوز/حضر/…`) to avoid a translation layer; define them once as an `enum` in `entities/`.
- **T7** **Dates:** `date` columns are stored as `YYYY-MM-DD` strings in the clinic timezone (`TZ=Asia/Hebron`); timestamps use UTC `timestamptz`. Never use `new Date()` to calculate “today” except through `common/dates.ts`.
- **T8** **Privacy:** patient/visit records must only be returned through `filterFields(entity, role, obj)` and the doctor's data scope. Apply the same filtering to REST **and** Socket. A record the user is not allowed to access returns `404`, not `403`.
- **T9** Variable-length items (`items/lines/vitals`) remain `jsonb`; any field needed for reporting queries must be extracted into a column/table (with a documented decision).
- **T10** Reference field names: `patientId, doctorId, clinicId, specialtyId, natId, visitId, apptId, invoiceId, medicineId, supplierId…` (legacy frontend fields `patient/doctor/...` are mapped in the adapter layer; see §10).
- **T11** Unified error format (to be implemented in P2): `{ statusCode, code, message, details? }`, where `code` is a stable machine-readable value (`slot_taken`, `stale`, `overpay`, `forbidden`…) and `message` is an Arabic message suitable for display.
- **T12** No business logic in Controllers: thin Controller → Service → Repository. (The current code puts logic in Controllers for the speed of the initial build; **P2 must refactor this** before adding new modules.)

---

## 4) Table Mapping: Frontend → Backend

| `localStorage` table | New entity/table | Status |
|---|---|---|
| users | `users` | ✅ |
| clinics, specialties, nationalities, doctors, services | Same names | ✅ |
| settings (brand/hours) | `settings(key,value)` | ⚠️ Read-only within Slots; **write API in P3** |
| patients | `patients` | ✅ |
| appointments | `appointments` | ✅ |
| visits (+ legacy encounters) | `visits` | ✅ |
| invoices | `invoices` | ⚠️ List + payment; manual creation/discount/closing/recalculation remain → P6 |
| payments, refunds, expenses, cashcloses | `payments, refunds, expenses, cash_closes` | ⚠️ Payments only → P6 |
| rx (+ legacy prescriptions) | `prescriptions` | Entity only → P4 |
| rxfavs, rxtemplates, dxtemplates | **New:** `templates(kind,ownerDoctorId,shared,data)` | ❌ P8 |
| medicines, medbatches, stocklog | `medicines, med_batches, stock_movements` | Entity only → P4 |
| labreqs (+ legacy labOrders), labtests (+ legacy labTests) | `lab_requests, lab_tests` | Entity only → P5 |
| suppliers, supplies, supplylog, purchases | `suppliers, supplies, purchases` (+ **new** `supply_movements`) | Entity only → P7 |
| notifs (+ legacy notifications) | `notifications` | ⚠️ Written by booking/arrival; read API → P8 |
| doctasks, docnotes | `doctor_tasks` (+ notes → `doctor_notes` column/table) | Partially entity-defined → P8 |
| docs (certificates/medical leave/referrals) | **New:** `medical_documents(kind,visitId,doctorId,data)` | ❌ P8 |
| waitlist | **New:** `waitlist` | ❌ P3 |
| queue tickets/names (queue display) | Derived from appointments + `queue_tickets` if needed | ❌ P3 |

> Legacy duplicate tables (`labOrders, labTests, prescriptions, encounters, notifications`, under different names in some files) must be audited in P0/P1 to confirm they are leftovers from previous versions and not live data.

---

## 5) Phases (Roadmap)

**Status key:** `[x]` Completed · `[~]` Partially completed · `[ ]` Not started. Every task has a stable ID (e.g. `P4.3`).

### P0 — Foundation and Decisions `[x]`
- [x] P0.1 Analyze the frontend and old server; inventory tables and roles.
- [x] P0.2 Select the platform and write `DESIGN.md`.
- [x] P0.3 Define all database entities.

### P1 — Core `[x]`
- [x] P1.1 auth/users/permissions/guards
- [x] P1.2 catalog, patients, appointments (+slots), public booking
- [x] P1.3 visits + automatic invoice + transactional payment
- [x] P1.4 role-filtered realtime
- [x] P1.5 21 integration tests

---

### P2 — Strengthen the Foundation (Before Any New Feature) `[ ]` ⟵ **Start Here**

**Goal:** Resolve D1, D2, D8, D10 and refactor the architecture according to T12 to prevent structural debt from accumulating.

- [x] P2.1 **Migrations:** core migration infra + business modules (auth, catalog, patients, appointments, booking, visits, billing, realtime, settings) verified; smoke.mjs added (23 assertions) and runs in npm test. Extended P1 domain (pharmacy/lab/cash/purchasing/audit/tasks/notifications) not in scaffold.
- [x] P2.2 **Unified Exception Filter** (T11) + stable error codes + `errors.ts`.
- [x] P2.3 **Service architecture:** controllers thin; service layer present from inception; OCC/billing fixes verified.
- [x] P2.4 **Refresh/Logout:** 15m access JWT, hashed rotating refresh, reuse detection, logout/logout-all, session-security migration; 34/34.
- [x] P2.5 **Testing:** unit 39 + integration runner (throwaway DB); smoke 23 assertions.
- [~] P2.6 **CI:** workflow statically validated (YAML, scripts, paths, migrated `nabd` DB); UNVERIFIED on GitHub.
- [x] P2.7 **Structured logging** (pino): requestId, redaction, health/ready, security warns; 25/25.
- [x] P2.8 **ESLint/Prettier** + `.editorconfig`; lint exit 0 (0 warnings), format:check pass.

**Acceptance criteria:** `npm ci && npm run migration:run && npm test` succeeds on a clean machine; CI is green; `synchronize` is disabled in production; all errors use the T11 format.

---

### P3 — Complete Appointments, Reception, and Settings `[ ]`

- [x] P3.1 **Settings API:** `GET /settings/brand` (public, safe fields only) · `PUT /settings/brand` (`manage`): name, logo, `open/close` with validation (0–24, open<close). On change, broadcast `doc:upsert settings`.
- [x] P3.2 **Appointment pagination** using a cursor instead of the 1000-record cap (D4), with `status` and `patientId` filters.
- [ ] P3.3 **Prevent duplicate patients (D5):** detect similarity (normalized name + last 9 phone digits) when staff create a patient → `409 duplicate_patient {candidates}`, with `force=true` available to reception.
- [ ] P3.4 **Automatic “No-show”:** scheduled end-of-day job (`@nestjs/schedule`) changes past `محجوز` appointments with no visit to `لم يحضر`, releases the slot, and broadcasts updates. Must be safe to run repeatedly (idempotent).
- [ ] P3.5 **Online bookings** (`online.html`): `GET /appointments?source=online&regStatus=incomplete`; completing registration = `PATCH /patients/:id` followed by marking the patient as arrived. Prevent arrival check-in for patients with incomplete profiles (Decision §13-Q4).
- [ ] P3.6 **Waitlist:** `waitlist` CRUD + when a slot becomes available (cancellation), notify reception about the first matching entry.
- [ ] P3.7 **Queue display:** `GET /queue/today` (for `queue`): derived data, first name only for privacy, and `queue:update` broadcasts.
- [ ] P3.8 **Resolve and implement the doctor status decision (D9/Q2).** Link the examination service by ID, not by name: `settings.visitServiceId`.
- [ ] P3.9 **Print pages:** `GET /appointments/:id/slip` (appointment slip and patient card), returning only fields permitted for the role.
- [ ] P3.10 **Daily summary:** `GET /reports/daily?date` (arrivals/no-shows/cancellations/amount collected/unpaid amount) for `cash`.

**Acceptance criteria:** Tests verify that running the no-show transition twice does not duplicate effects; duplicate patients are rejected unless `force` is used; changing business hours updates available slots immediately.

---

### P4 — Pharmacy and Inventory `[ ]`

**Business rules (from the frontend):** full/partial dispensing · expired medicines or quantities exceeding available stock must not be dispensed · allergy warning (requires explicit confirmation) · stock deduction uses **FIFO** (earliest expiry first) · notify the doctor after dispensing · notify the pharmacy about low stock · the invoice is updated only with medicines **actually dispensed and their dispensed quantities** · a closed invoice is never changed automatically.

- [ ] P4.1 **Medicines CRUD** (`medicines.write`) + `GET /medicines?q&lowStock&expiring` with indicators (low stock / expiring soon / expired).
- [ ] P4.2 **Receive stock:** `POST /medicines/:id/batches` (lot, expiry, qty) → transaction: create batch + `stock_movements(receive)` + update `medicines.stock` (calculated from the sum of batches, with an audit script to compare the values).
- [ ] P4.3 **Prescription:** `POST /visits/:id/rx` (doctor who owns the visit; visit must be in progress) calculates `qty = units × freq × days`, rejects expired medicine, returns `allergyHits`, and requires `confirmAllergy:true`; send `rx_new` notification to pharmacy.
- [ ] P4.4 **Pharmacy queue:** `GET /rx?status=` (new/dispensed/all), with limited patient fields (name, age, gender, allergies, diagnosis).
- [ ] P4.5 **Dispensing:** `POST /rx/:id/dispense {items:[{medId,qty}], confirmAllergy}`: one transaction: lock prescription, then batches (`FOR UPDATE ORDER BY expiry`) → FIFO deduction → `stock_movements(dispense)` → update `items[].dispensed/batches` → status `مصروفة/مصروفة جزئياً` → rebuild invoice lines (`src:'rx'`) if it is not closed → notifications (doctor + `low_stock`) → broadcast. Use an idempotency key to prevent duplicate dispensing on retries.
- [ ] P4.6 **Cancel prescription** (before dispensing only) and **return** (optional; pending Decision Q5).
- [ ] P4.7 **Dosage labels:** `GET /rx/:id/labels` (dispensed prescriptions only) and **print prescription** `rx.print` (prescribing doctor + admin).
- [ ] P4.8 **Scheduled job:** convert expired batches into `expire` stock movements and send alerts N days before expiry.
- [ ] P4.9 **Drug interactions** (`interactions.js`): move the interactions table into `drug_interactions` and check interactions server-side when prescribing (warning, not a blocker).

**Acceptance criteria:** Concurrency tests: two simultaneous dispensing requests for the same prescription → only one succeeds; dispensing more than available stock → `409 insufficient_stock` with no partial changes; batch totals always equal `medicines.stock`; expired batches are never consumed; the invoice reflects only dispensed items.

---

### P5 — Laboratory `[ ]`

**Rules:** queue (urgent items first) → sample reception → enter results with automatic evaluation (normal/high/low based on the catalog) → approval · save as draft · edit after approval (requires `lab.override` for admin or an audit log) · printing restricted to the doctor who owns the request · lab technician sees only name/age/gender.

- [ ] P5.1 **Test catalog** CRUD (`labtests.write`), category, numeric/text type, unit, reference range, price, `active`.
- [ ] P5.2 **Order a test:** `POST /visits/:id/lab` (doctor who owns the visit): priority, clinical information, catalog snapshot (name/price/range at order time), invoice lines with `src:'lab'`, and `lab_new` notification.
- [ ] P5.3 **Laboratory queue:** `GET /lab?status=` ordered by urgency, then oldest first.
- [ ] P5.4 **Status workflow:** `PATCH /lab/:id/receive`, `/results` (save draft), `/approve` — controlled transitions and OCC; the server calculates the result `flag` (do not trust values sent by the client).
- [ ] P5.5 **Notify the doctor** (`lab_done`) + broadcast + **print report** `GET /lab/:id/report` with permitted fields only.
- [ ] P5.6 **Edit after approval:** record old/new values in `audit_log`.

**Acceptance criteria:** Lab technicians cannot see allergies or diagnoses; another doctor cannot access the report (404); changing a catalog price does not alter previous orders.

---

### P6 — Finance and Cash Register `[ ]`

- [ ] P6.1 **Invoices:** manual creation (`invoices.write`), manual line items, **discount** (maximum percentage/amount controlled by settings), **settlement** (payment type, close invoice), `POST /invoices/:id/recalc` for automatic recalculation. A closed invoice is not changed automatically (T2 + `situation` rule). Editing a closed invoice requires an explicit authorized workflow + audit log.
- [ ] P6.2 **Receipts:** gap-free sequential numbering for each type (`receipt_no` through a locked counters table) + `GET /receipts/:type/:id` for printing.
- [ ] P6.3 **Refunds:** `POST /invoices/:id/refunds` (must not exceed paid amount − previous refunds; reason required), in a transaction and with invoice update.
- [ ] P6.4 **Expenses** CRUD (`cash.write`).
- [ ] P6.5 **Cash closing:** `POST /cash/close` in a transaction, collecting all unclosed transactions (`closeId IS NULL`) for the user/day, calculating (payments/refunds/expenses/net), creating `cash_closes`, and setting `closeId` on every included transaction. A closed transaction cannot be modified. Provide a printable closing report.
- [ ] P6.6 **Admin has view-only access** to the cash register (according to `PERMS`).
- [ ] P6.7 **Reconciliation:** nightly audit job verifies `sum − discount − Σpayments + Σrefunds = net` for every invoice and raises an alert for any discrepancy.

**Acceptance criteria:** Concurrency tests for payments + refunds; two simultaneous cash-closing requests must not duplicate transactions; receipt numbers must remain unique under load.

---

### P7 — Purchasing and Supplies `[ ]`

- [ ] P7.1 Suppliers/Supplies CRUD (`supplies.write`) + reorder threshold and low-stock alert.
- [ ] P7.2 **Purchase order:** draft → receive → cancel; **receiving is transactional**, increases inventory and writes `supply_movements`, and cannot be received twice (idempotent).
- [ ] P7.3 **Supplier payments:** partial payments against purchases; calculate the outstanding balance; payments must not exceed the total.
- [ ] P7.4 **Issue supplies** (consumption) and maintain a movement log.
- [ ] P7.5 Print purchase order: `GET /purchases/:id/print`.

**Acceptance criteria:** The `purchasing` role must not be able to access any patient data (negative authorization test for every endpoint).

---

### P8 — Notifications, Doctor Templates, Tasks, and Medical Documents `[ ]`

- [ ] P8.1 **Notifications:** `GET /notifications` (scoped by role/doctor/user), `PATCH /:id/read`, `POST /read-all`, unread counter, `notif:new` broadcast. Standardize types (`patient_arrived, rx_new, lab_new, lab_done, rx_dispensed, visit_done→reception, low_stock, booking_new`).
- [ ] P8.2 **Templates** (`templates`): diagnosis/prescription/favorites; doctors own their templates and can read shared templates; admin manages shared templates (`templates.shared`).
- [ ] P8.3 **Doctor tasks and notes:** accessible only by their owner (404 for everyone else).
- [ ] P8.4 **Medical documents** (certificates/sick leave/referrals): `medical_documents` linked to a visit, numbered, and printable through `doc.print` (owning doctor + admin view access).
- [ ] P8.5 **Patient timeline:** `GET /patients/:id/timeline`: ordered visits + prescriptions + tests, restricted to the doctor's own patients and filtered fields.

**Acceptance criteria:** Zero cross-doctor data leakage (test every endpoint using a doctor who does not own the record).

---

### P9 — Reports and Auditing `[ ]`

- [ ] P9.1 **Reports** (`reports`, admin): daily/monthly revenue, by doctor/clinic/service, most-used medicines and tests, appointments (arrivals/no-shows), low stock, unpaid balances. Use indexed aggregate queries and optionally Materialized Views.
- [ ] P9.2 **Export** CSV/XLSX with a row limit and authorization.
- [ ] P9.3 **Comprehensive audit log:** patient file/visit/result views, dispensing, invoice closure, edits after approval, role changes, repeated failed logins. `GET /audit` (admin) with pagination and filters. **The application must not allow audit records to be modified or deleted.**
- [ ] P9.4 Data retention and archiving policy.

**Acceptance criteria:** Report figures equal raw-table aggregates in comparison tests; every report completes in under 2 seconds with 200,000 generated visits.

---

### P10 — Files and Images `[ ]`

- [ ] P10.1 Object storage (S3/MinIO, with a replaceable `StorageService` interface) + short-lived signed URLs.
- [ ] P10.2 Upload patient images and logo: validate MIME type/size/dimensions, re-encode to remove EXIF, enforce role-based limits.
- [ ] P10.3 Migrate `patients.img` from data URLs to objects using a safe, repeatable data migration (D7).
- [ ] P10.4 Malware scanning for attachments if medical attachments are allowed in the future.

---

### P11 — Frontend Integration and Migration from `localStorage` `[ ]`

- [ ] P11.1 **Frontend API layer:** `apiClient` module (in-memory token + refresh, handle 401/409 by error code), and map field names (§4/T10) in one place.
- [ ] P11.2 **Replace `realtime.js`:** migrate the eight tables first without changing behavior; then migrate table by table according to phases P3–P8. Legacy pages continue working until their table is migrated (`DB` remains a read cache).
- [ ] P11.3 **Remove `DEMO_USERS`** from the frontend, authenticate through `/auth/login`, and resolve the homepage by role using `/auth/me`.
- [ ] P11.4 **Import data:** `POST /admin/import` (admin, one-time, transactional, dry-run first, remaps references and reports orphaned/duplicate records) + browser JSON export tool.
- [ ] P11.5 `useTable(name)` for React (subscribe to `doc:upsert`) according to `docs/MIGRATION.md`.
- [ ] P11.6 **E2E test** (Playwright) for the complete workflow: online booking → reception → arrival → examination → prescription → dispensing → laboratory → invoice → payment → cash closing, using multiple devices/roles.

**Acceptance criteria:** No direct `localStorage` reads/writes remain on any migrated page; E2E suite is green.

---

### P12 — Production Readiness `[ ]`

- [ ] P12.1 **Docker:** multi-stage build + `docker-compose.prod.yml` (app, postgres, redis, nginx/caddy) + health checks.
- [ ] P12.2 **Horizontal scaling (D3):** Redis for Throttler and `@socket.io/redis-adapter`; scheduled-job locks (`pg_advisory_lock`) to prevent duplicate execution.
- [ ] P12.3 **Security:** OWASP API Top 10 review (BOLA/IDOR, mass assignment, rate limiting), Helmet/CSP headers, restricted CORS, request-size limits, secrets manager, `JWT_SECRET` rotation, dependency scanning (`npm audit`/Dependabot), basic penetration test.
- [ ] P12.4 **Privacy and compliance:** encrypted disks and backups, minimize logged data, retention policy, “right to access/correct” procedure, and review of local health-data requirements.
- [ ] P12.5 **Backups:** daily `pg_dump` + WAL/PITR, encryption, documented monthly restore test, RPO ≤ 15 min / RTO ≤ 1 hour (adjustable).
- [ ] P12.6 **Monitoring:** Prometheus metrics (request latency, 5xx errors, 409 errors by type, Socket connections, lock queue depths), alerts, error tracking (Sentry), dashboards.
- [ ] P12.7 **Performance:** indexes based on `EXPLAIN` for hot queries, load test (k6): 50 concurrent users + 20 bookings/second for the same slots with no duplicates, p95 < 300 ms for reads.
- [ ] P12.8 **Deployment:** dev/staging/prod environments, blue-green or rolling deployment, safe automatic migrations (expand/contract), rollback plan.
- [ ] P12.9 **Operations documentation:** Runbook, incident guide, generated and published OpenAPI/Swagger, developer guide.

---

## 6) Fixed API Specifications (Must Be Followed for New Endpoints)

- Prefix `/api`, JSON, plural resource names, standard HTTP verbs; non-CRUD actions use `POST /<res>/:id/<action>`.
- Pagination: `?limit≤100&cursor=` (or `page` for small lists), response `{items, total?, nextCursor?}`.
- Writes to contested records require `version` in the request body; conflicts return `409 stale` with `current`.
- Retryable financial/inventory operations accept the `Idempotency-Key` header (stored in an `idempotency_keys` table with an expiration period).
- Document every endpoint in OpenAPI (`@nestjs/swagger`) with error examples.

## 7) Role Matrix (Quick Reference — Source: `common/permissions.ts`)

| Role | Can access / manage | Cannot access / do |
|---|---|---|
| admin | View everything; manage reference data, users, and shared resources | Add patients, book appointments, provide treatment, dispense medicines, enter results |
| reception | Patients, appointments, invoices, cash register, arrivals | Clinical data |
| doctor | Own patients/appointments/visits, prescriptions, tests, templates, tasks | Other doctors' patients, cash register, inventory |
| pharmacist | Prescriptions, dispensing, inventory | Vital signs, invoices |
| lab | Lab requests, results, catalog | Allergies, diagnoses |
| purchasing | Purchasing and supplies | Any patient data |

Every new task must add a **negative authorization test** for every role that is not authorized.

## 8) Testing Strategy (Pyramid)

1. **Unit:** pure functions (permissions, filterFields, slots, norm, financial calculations, result evaluation).
2. **Integration (highest priority):** every endpoint against real PostgreSQL, with concurrency scenarios (`Promise.all`) for every unique constraint and every financial/inventory transaction.
3. **Contract:** compare response shapes against the OpenAPI schema.
4. **E2E:** Playwright for the complete clinic workflow (P11.6).
5. **Load and chaos:** k6 + drop the database connection during transactions to verify that no partially completed states are created.
- Minimum coverage: 80% for services, 100% for financial and inventory logic.

## 9) Compact Status Table (Agent Maintains This)

| Phase | Status | Notes |
|---|---|---|
| P0 Foundation | ✅ | P0 #1-#4 applied: JWT fail-fast, scheduler flag normalization, auth token contract, notification guards |
| P1 Core | ✅ | 21/21 tests; P1 #5-#9 applied (payment idempotency, seed roles, USE_SERVER, CORS/shutdown, pagination caps) |
| P2 Hardening | ✅ | Steps 2-8 DONE; CI UNVERIFIED on GitHub |
| P0/P1/P2 remediation (pass 2) | ✅ | Payment ledger persistence (separate from invoice totals), `nationalId` column + round-trip, notification list cap 1..200, centralized JWT secret provider, frontend idempotency/single-flight + server-auth guard + escape aliases |
| Security remediation (pass 3) | ✅ | Fail-closed doctor scoping (appointments/visits/patients/timeline/documents), role-scoped notification reads, DB-derived JWT `doctorId`, booking/slots/purchasing/interaction input validation, locked rx cancel, security headers + socket CORS, purchasing entities registered + persisted `paid`, frontend demo-seed gating |
| Public site wiring (pass 4) | ✅ | `GET /api/public/doctors` returns real site/services/specialties/doctors; `POST /api/public/book` accepts the site payload and persists an online appointment; JSX attribute/`checked` fixes; chat 404 removed |
| Public catalog unification (pass 5) | ✅ | Public payload now returns real active clinics + specialties + doctors with `clinic`/`clinicId`/`specialty`/`specialtyId`; `active` columns on `clinics`/`doctors` (migration `1796130000000`); seed creates the demo catalog idempotently and adopts `Dr. Seed`; booking resolves clinic name then specialty name and never picks an inactive doctor; reception sees the online appointment |
| Seed + test determinism | ✅ | Doctor accounts (`doctor2/3/5/6`) seeded only off-production with `DOCTOR_PASSWORD`, guarded by doctor-exists / not-already-linked / username-free checks; integration runner pins `CLINIC_TZ=Asia/Baghdad` for app+seed+tests so a developer `.env` cannot skew dated assertions |
| P3 Appointments/settings | ✅ | Settings + keyset pagination + slip/card (step-17) + daily summary (step-18) |
| P4 Pharmacy | `[~]` | Steps 19 (Catalog) & 20 (Batch receive + idempotency) completed |
| P5 Laboratory | ✅ | Steps 28-33 DONE (catalog, request, queue, workflow, report, amendment) |
| P6 Finance/cash register | `[~]` | Steps 34-40 DONE (invoice lifecycle, receipts, refunds, expenses, cash close, integrity audit) |
| P7 Purchasing | `[~]` | Steps 41-45 DONE (suppliers, supplies, purchase orders, payments, consumption, print) |
| P8 Notifications/templates/documents | `[~]` | Steps 46-52 DONE |
| P9 Reports/auditing | `[~]` | Steps 53-54 DONE |
| P10 Files | `[~]` | Steps 55-58 DONE |
| P11 Frontend integration/migration | `[x]` | Steps 59-65 DONE; PG single-source pass: legacy `ClinicWeb` clinics/doctors/appointments/online bridged to `/api` (Part 3); specialties write-through via `/api/catalog/specialties` added (Part 4); login redirect loop fixed (all pages load `api.js`); **server-down overlay: `window.NabdServerDown.show()` called from every probe() failure path in api.js; all HTML pages now load server-down.js before api.js; login.html greeting null-guard fixed** ; user creation from `users.html` now returns 201 via `POST /api/catalog/users` with valid payloads (doctor role, full name, active flag, password, username); a duplicate username now returns `409 duplicate_username` instead of `400`. Full account lifecycle: `PUT` hashes only a non-blank password (blank = keep), updates username/role/isActive/doctorId (`null` clears), `404 user_not_found` for missing ids, `DELETE` returns 200 and drops sessions; `GET`/`POST`/`PUT` never expose `passwordHash`; `users.html` lists real Postgres accounts for admins**. `invoice.html` payment UX: cash (`نقد`) save requires full payment with a required-amount message, closing (`مغلقة`) is blocked while a balance remains, and credit (`اجل`) + open invoices still accept zero/partial payment** |
| ClinicWeb wiring step 1a (visit clinical fields) | `[~]` | Backend only: migration `1796131000000` adds complaint/history/vitals/notes/follow_up; `PATCH /visits/:id` validates and persists them with version OCC; doctor/admin edit, other doctor 404; new clinical fields hidden from reception/pharmacist/lab (existing diagnosis remains pharmacist-visible for the rx queue); `visit-clinical.mjs` added. Frontend wiring in step 1b still pending |
| ClinicWeb wiring step 1b (server-backed visits frontend) | `[x]` | Frontend wired to visit API: hydration replaces stale local cache (dashboard no longer merges `getServerVisits()` with local rows); visible ar/en truncation banner when `total > items`; `visit.js` load/save/finish/reopen server-only with `ex_notes`↔`clinicalNotes`, version OCC, bilingual errors and stale reload; `GET /api/visits` list date alias fixed (`to_char(appt.date,'YYYY-MM-DD')` + `appt.date` filter); public header/footer/mobile staff login translation `cta_staff_login`, duplicate login button removed, nav single-line at 1366x768 ar/en. Integration: 39/40 files pass; `visit-list.mjs` 24 pass/1 fail due to fixture asserting `total=2` while creating 3 visits for the same patient (test unmodified). |
| P12 Production | `[~]` | Steps 66-73 DONE |
| **Permission audit (this task)** | ✅ | Full permission matrix organized; 711 integration tests pass (0 failures); typecheck/build pass; smoke.mjs untouched; role/ownership checks documented and verified; no 403 on valid doctor visit actions (cross-doctor → 404 by design) |
| Demo purge D1 (MODIFICATIONS-DEMO-LINK items 1–5) | ✅ | Public site fake content/Unsplash/live stats removed, real services only and empty sections hidden; backend seed accounts-only by default, demo catalog/services + billing setting behind `SEED_DEMO_CATALOG=true` + non-production; local panel seed keeps demo accounts + editable clinical templates only; `book.html` server-only, legacy bridge local booking disabled, dead placeholder links fixed, `soon` menu render removed. Unit 94/94, integration ALL PASSED, typecheck/build/frontend build PASS; lint 18 errors + format:check 31 files unchanged pre-existing. No existing DB rows deleted. |

**Recommended execution order:** P2 → P3 → P4 → P5 → P6 → (P7 ∥ P8) → P9 → P10 → P11 → P12.
(P11.1–P11.3 may be started early after P3 to test login and appointments against the new backend.)

## 10) Frontend Integration — Mapping Rules

- Field names: `nat→natId · specialty→specialtyId · clinic→clinicId · patient→patientId · doctor→doctorId · med→medicineId · supplier→supplierId`.
- Appointments/visits: numeric `id` remains unchanged; legacy `_v` → `version`.
- Handle `409` responses: `slot_taken` → show “The slot was just booked” without saving locally; `stale` → replace the local record with `current` and notify the user.
- Tokens: access token in memory; refresh token in an `HttpOnly; Secure; SameSite=Strict` cookie (to be decided in P2.4) — **never store tokens in `localStorage`**.

## 11) Project Success Metrics (Project Definition of Done)

- No operational data in the browser; the server is the single source of truth.
- Zero double bookings, zero duplicate dispensing, and zero discrepancies in the nightly financial audit.
- Zero cross-role data leaks in comprehensive negative authorization tests.
- Full clinic workflow E2E is green, load test is within limits, and backup restoration has been verified.
- Complete OpenAPI documentation, published Runbook, and working CI/CD.

## 12) Deferred Ideas (Non-committed Backlog)

Appointment reminders via SMS/WhatsApp · patient portal (results/appointments) · insurance and claims · FHIR/HL7 · multiple branches (tenant/branch) · external calendar (iCal) · electronic document signatures · OCR for paper prescriptions.

## 13) Decision Log and Pending Questions

| # | Question/decision | Status | Temporary assumption |
|---|---|---|---|
| Q1 | Is the facility a single clinic or does it have multiple branches? (affects the schema) | **Pending** | Single clinic |
| Q2 | Can a doctor change appointment statuses other than “تم”? | **Pending** | “تم” only |
| Q3 | Currency, rounding method, and tax (VAT)? | **Pending** | Shekels, no tax, two-decimal rounding |
| Q4 | Should check-in be blocked for an online-booking patient until their profile is completed? | **Pending** | Yes (required by the current frontend) |
| Q5 | Can dispensed medicine be returned to inventory? | **Pending** | No |
| Q6 | Health-data retention policy and legal retention period | **Pending** | No permanent deletion of clinical records |
| Q7 | Hosting environment (cloud/on-premises) and data residency requirements | **Pending** | Not specified |
| Q8 | Is there real data in `localStorage` that needs to be migrated? | **Pending** | Demo data only |
| D-001 | PostgreSQL + TypeORM + JWT + Socket.io | ✅ Decided | — |
| D-002 | Arabic status values stored as text in the database (T6) | ✅ Decided | — |

## 14) Progress Log (Add a New Row at the Top at the End of Every Session)

| Date | Phase/task | Work completed | Tests | Notes/decisions |
|---|---|---|---|---|
| 2026-12-30 | Demo purge D1 (MODIFICATIONS-DEMO-LINK items 1–5) | Branch `fix/demo-purge` from `a3baf81`; commits `8c00748` (public demo purge), `1f9b80b` (real services only), `5caf8e1` (backend accounts-only default seed + `SEED_DEMO_CATALOG` gate), `2645dbf` (panel local seed no fake doctors/stock/demo loaders), `b9b1009` (server-only `book.html`, bridge local booking disabled, placeholder links fixed, `soon` menu render removed). Public site components/`script.js` cleaned of demo arrays/labels/blog/before-after/Unsplash/fake live stats; admin-driven sections hide when empty. Panel seed keeps `DEMO_USERS` and editable `dxtemplates`/`rxtemplates` only. Backend accounts unchanged; demo catalog + services + billing setting require explicit non-production flag; integration runner opts in; README notes flag. | Frontend build PASS (72 modules); backend typecheck/build PASS; unit 94/94 PASS; integration ALL PASSED; fresh-DB default seed: 6 users, 0 clinics/specialties/doctors/services, pharmacy setting only; `SEED_DEMO_CATALOG=true` non-prod: 3 clinics/3 specialties/3 doctors/4 services + billing + pharmacy; backend six-role login/me/logout/refresh-revoked PASS; panel seven demo accounts (six roles) login/logout PASS; public grep `تجريب\|demo\|unsplash` zero matches; lint 18 errors / format:check 31 files unchanged from baseline. | Owner defaults applied: clinical templates stay editable; blog/before-after/announcements hidden until real content; no public services => section hidden; pre-existing demo DB rows NOT auto-deleted (owner review needed); AI chat deferred to D4; static marketing sections documented/deferred D4. `js/app.js` dead legacy untouched; `bridge.html` unreferenced and kept pending D3 removal. No secrets, no new deps, no push. |
| 2026-12-19 | ClinicWeb wiring step 1b (server-backed visits frontend + public header) | `dashboard.js`/`myday.js` no longer merge server visits with stale local cache; start visit via `POST /api/visits/start/:apptId`; appointment status `تم الحضور` only from `محجوز`. `api.js` hydration replaces `DB.visits` from `{items,total,limit}` with `limit=500`, shows/hides bilingual truncation banner when `total > items`, maps vitals and `clinicalNotes`→`notes`, bilingual `visitErrorText`. `visit.js` load/save/finish/reopen server-only with `ex_notes`↔`clinicalNotes`, `version` OCC, stale reload, no localStorage fallback. `visits.service.ts` list query uses `to_char(appt.date,'YYYY-MM-DD')` as `visit_date` and filters `appt.date`. Public site header/footer/mobile staff login via `cta_staff_login` (`دخول الموظفين` / `Staff login`), duplicate login button removed, nav nowrap at 1366x768 ar/en; before/after screenshots in `.opencode/screenshots/`. | typecheck PASS; backend build PASS; frontend build PASS; unit 72/72 PASS; integration 40 files: 39 files PASS, `visit-list.mjs` 24 pass/1 fail; two-context Chrome CDP test PASS (doctor/admin isolated contexts: start, save, finish, reload; identical diagnosis/notes/complaint/vitals/status/version in both and on server; hydrated cache replaced fake local rows). | Playwright not installed, so raw Chrome CDP was used and reported honestly. `visit-list.mjs` failure is a test/fixture defect: fixture creates 3 visits for the same patient (a, b owner + c other doctor) then expects `patientId` filter `total=2`; test unmodified, needs owner decision. Consumer audit: hydrated `DB.visits` is read by visit/flow/timeline/docprint/invoice/dashboard/daily/queue/myday/apptslip/reports/appointments/rx/helpers; local-only rx/lab/docs unchanged. No invoice/payment logic changed; no push. |
| 2026-12-15 | ClinicWeb wiring step 1b (visit server endpoints) | `[x]` | Visit API: GET /api/visits/:id via NabdAPI, PATCH /api/visits/:id with version-mapped ex_notes↔clinicalNotes, POST /api/visits/start/:apptId hydrates local cache, POST /api/visits/:id/finish with 409 stale-reload, POST /api/visits/:id/reopen via existing endpoint; finishVisit uses NabdAPI with stale conflict reload; bilingual error messages via visitErrorText; truncated list warning when total > items; visit.js server mode init. typecheck PASS; build PASS. | typecheck PASS; build PASS. | `1796131000000-AddVisitClinicalFields` (complaint/history/vitals/notes/follow_up; diagnosis already existed), entity columns, validated `PATCH /visits/:id` with optimistic version check (409 stale + current), field filtering via FIELD_ACCESS, and new `test/integration/visit-clinical.mjs`. API exposes notes as `clinicalNotes` (DB column `notes`) to avoid the legacy hidden `notes` key in `permissions.spec.ts`; the frontend `notes` input key is accepted as an alias. Out of scope: timers/segStart/durSec and follow-up skip/booked metadata; frontend visit.js/myday.js/dashboard.js wiring remains step 1b. Real DB billing setting is `{visitServiceId:1}` and service 1 exists (50.00), so `POST /visits/start/:apptId` will not return `visit_service_not_configured` | typecheck PASS; build PASS; unit 72/72 PASS; integration ALL PASSED — 40 files, 1644 passed / 0 failed (smoke 23, appointments.pagination 36, auth.refresh 34, batches 53, billing-settings 22, catalog-users 56, daily-summary 27, expiry 20, interactions 23, invoices.create 6, lab.amend 16, lab.catalog 36, lab.postcommit 11, lab.queue 22, lab.report 12, lab.requests 22, lab.workflow 17, logging 25, medicines 12, no-show 11, online-bookings 14, patients.duplicates 13, permissions.matrix 711, print-slip-card 38, public-booking-race 36, public-site.catalog 30, public-site 22, purchasing.payments 15, queue 18, rx.cancel 12, rx.create 37, rx.dispense 42, rx.labels 22, rx.queue 26, security.regressions 25, settings 18, throttle 10, visit-clinical 48, visits-billing 18, waitlist 5) | Diagnosis stays visible to pharmacists by existing design (rx queue/labels read it through filterFields); no existing test or payment/overpayment logic modified; commit local only, no push |
| 2026-12-14 | P1 mobile | Added viewport meta to ClinicWeb/index.html & bridge.html; fixed .reveal[data-rv] horizontal overflow on mobile (translateY instead of translateX); added min-height:44px tap targets for .icon-btn,.social-btn,.share-btn,.ls-book,.mini-cta a,.foot-links a,.foot-contact a,.foot-hours a,.foot-top in @media (max-width:900px) site CSS and @media (max-width:820px) ClinicWeb CSS; added form field styling to book.html (.bk input/select min-height 44px, labels, .slot); added wk-bars overflow-x:auto for week grid; created MOBILE_FIX.md with per-page measurements at 360/390/1366 ar+en; updated FIX_STATUS.md with current verdicts; typecheck + build pass; mobile-audit harness deleted; committed locally | typecheck PASS; build PASS; all pages measured at 360/390/1366 ar+en: sw==vw, maxX==0, small-tap count 0 after fixes; mobile-audit/ deleted; git commit feat(mobile): Phase 1 touch targets and viewport fixes | No horizontal page scroll anywhere; touch targets ≥44px on mobile; reveals vertical only; wk-bars scrollable; book.html inputs styled; footer links sized |
| 2026-12-10 | Permission audit (this task) | Full permission matrix organized across NestJS controllers & frontend; 711 integration tests pass (0 failures); typecheck/build pass; smoke.mjs untouched; role/ownership checks documented; 403 root cause identified as frontend lock message for cross-doctor visit access (→ 404 by design); no source files modified; all acceptance criteria met | typecheck PASS; npm run build (backend + frontend) PASS; npm test:integration ALL PASSED (711/711, 0 failures); `git diff --stat -- nabd-backend/test/smoke.mjs` empty | Root cause: visit.html shows frontend lock message when doctor tries visit not owned by them — not an HTTP 403. Backend @Perm + service ownership checks work correctly (foreign doctor → 404, own doctor → 200). Permission ROLE_PERMS + FIELD_ACCESS + @Perm decorators already well-aligned. No code changes needed; task completed as audit/organization. |
| 2026-12-09 | invoice.html payment validation UX | `js/invoice.js`: `calc()` now exposes `disc/paid/due` (المجموع - الخصم) beside `net`; `saveBtn` blocks cash (`نقد`) invoices when `paid < due` with `يرجى إكمال الدفع — المبلغ المطلوب: <remaining>` and focuses/marks `tPaid`; blocks closing (`مغلقة`) while `net > 0` with `لا يمكن إغلاق الفاتورة قبل سداد كامل المبلغ — المتبقي: <net>`; credit (`اجل`) + open (`مفتوحة`) still accept zero/partial payment; service/patient checks stay first so the “أضف خدمة” message cannot fire because of a payment amount; stale errors cleared on new invoice; the settle modal blocks closing with a remaining balance too. `invoice.html` markup unchanged | `node --check js/invoice.js` PASS; frontend `npm run build` PASS; DOM-stub harness on the real script 15/15 PASS (cash 0/partial/full, discount due, credit zero, close-with-balance, settle close); `git diff --stat -- nabd-backend/test/smoke.mjs` empty | Cash invoices now require full payment at creation (by design); partial cash settlement remains possible through the تسوية modal, which only gained the close-with-balance guard. No backend changes |
| 2026-12-09 | User accounts end-to-end (create/update/delete/list + login) | Backend: new `UserUpdateDto` (all optional, blank password = keep, `doctorId: null` clears); `CatalogService` gained `toPublicUser` (never returns `passwordHash`/`tokenVersion`), explicit doctor-existence check -> `invalid_doctor_ref` (400), `userUpdate` applies username/role/isActive/doctorId and hashes only non-blank passwords, `404 user_not_found`, `23505`->409 / `23503`->400 helpers; `userDelete` runs in `ds.transaction` with `FOR UPDATE` and removes the user's sessions; controller uses the update DTO and DELETE answers 200 `{id,deleted}`. Frontend: `api.js` maps/hydrates server users for admins, sends role-correct `doctorId` (`null` for non-doctors), omits blank passwords, and shows Arabic messages for `validation_failed`/`invalid_doctor_ref`/`user_not_found`/`duplicate_username`; `crud.js` supports `optionalOnEdit`; `users.html` password optional on edit. Expanded `test/integration/catalog-users.mjs` | backend typecheck/build PASS; frontend build PASS; Node harness: user payloads + Arabic 400/404/409 messages PASS (9/9); `npm run test:integration`: catalog-users 56/56 PASS, every suite PASS except the pre-existing `daily-summary.mjs` timezone assertions; `test/smoke.mjs` untouched | Login still rejects inactive users (401) and the security trigger revokes sessions/bumps `tokenVersion` on password/role/isActive change, so password edits force re-login by design. Out of scope: no `full_name` column (UI name is display-only), no DB uniqueness for one-account-per-doctor, last-admin/self-delete protected only in the UI |
| 2026-12-09 | `POST /api/catalog/users` duplicate -> 409 | `salem` (id 38) already existed, so the 400 came from `userCreate` mapping PG `23505` to `BadRequestException({code:'duplicate_username'})`; that code was also missing from `ERROR_CATALOG`, so the filter replaced the Arabic message with `internal_error`. Now `23505` -> `ConflictException` (`duplicate_username`, 409), `23503` -> `invalid_doctor_ref` (400), both codes registered in `ERROR_CATALOG`; `UserCreateDto.doctorId` normalizes number/string to string (users.html payload unchanged). New `test/integration/catalog-users.mjs`: 201 + login 200 for a doctor user, duplicate -> 409, reception -> 403, 4 concurrent duplicates -> one 201 / three 409 | backend typecheck/build PASS; frontend build PASS; `npm run test:integration`: new suite 15/15 PASS, all other suites PASS except the pre-existing `daily-summary.mjs` timezone assertion (see notes); `test/smoke.mjs` untouched | Dev DB cleaned (salem + probe users deleted, no `verify_*`/`it_*` rows left). `daily-summary.mjs` "collected = 10.00" fails only because the dev `.env` sets `CLINIC_TZ=Asia/Hebron` (UTC+2 in January) while the test hardcodes Baghdad (+3) winter offsets; re-run with `CLINIC_TZ=Asia/Baghdad` gives collected 10 (15 otherwise) — unrelated to this change, test not modified |
| 2026-12-06 | User creation from users.html aligned | Fixed `POST /api/catalog/users` 400 mismatch: aligned `UserCreateDto` (added `isActive?: boolean`), `apiBody` (`password` instead of `passwordHash`, `doctorId` as string/omitted instead of `Number()`), and `catalog.service.userCreate` (persists `isActive` and `doctorId` from DTO). Verified `POST /api/catalog/users` -> `201`, `POST /api/auth/login` -> `200` login, test user cleaned up so DB stays clean. Build + typecheck pass; all 22 integration test files pass (0 failures). `test/smoke.mjs` untouched | backend typecheck/build PASS; frontend build PASS; `npm run test:integration` ALL PASSED (22/22 files, 0 failures); `test/smoke.mjs` untouched | DTO: `isActive?: boolean`; apiBody: `password` + `doctorId` as `String`/`undefined`; service: `isActive` + `doctorId` persisted from DTO |
| 2026-12-06 | Auth bearer-token fix | Root cause: `api.js` stored the JWT via `JSON.stringify` (storage held `"eyJ..."` with quotes) but `token()` returned the raw stored value, so every request sent `Authorization: Bearer "eyJ..."` → invalid JWT → 401, and the new 401 guard bounced to login. `token()` now JSON-parses the quoted value (tolerating raw legacy values) | backend typecheck/build/lint PASS; frontend build PASS; Node harness: storage value quoted, wire header `Bearer <bare token>` on all hydrate calls; 401 → refresh → retry uses the refreshed bare token; live `/api/catalog/clinics` with bare token 200; `test/smoke.mjs` untouched | `/api/clinics` is not a route (404); the real endpoint is `/api/catalog/clinics` |
| 2026-12-06 | Login loop fix + pre-deploy audit | Root cause: only 5 pages loaded `js/core/api.js`; every other page (incl. `dashboard.html`, the post-login landing) had `NabdAPI` undefined, so `serverAuthRequired()` fell back to legacy `localStorage` auth and `currentUser()` returned null → `layout.js` halted back to `login.html`. Added `api.js` to all 33 remaining auth pages; added a guarded 401 handler (clear session + single redirect to `login.html`, never from the login page); documented missing env vars (`CLINIC_TZ`, `STORAGE_DIR`, `REDIS_URL`, `MIGRATIONS_STRICT`) in `.env.example` | typecheck/build/lint PASS; frontend build PASS; Node harness: all 6 roles resolve a server session and land on `dashboard.html`, 401 on dashboard redirects once, 401 on login does not loop; static audit: 0 auth pages missing `api.js`, 0 `NabdAPI` refs without it, 0 broken internal `.html` links; live login 200 for admin/doctor/reception/pharmacist/lab/purchasing; `/api/public/doctors` 3 specialties + 3 active doctors; `test/smoke.mjs` untouched | Backend does not serve `ClinicWeb` (404 on :3000); production must serve it same-origin with `/api` proxied so `sameSite=strict` refresh cookie works. `book.html` + billing/settings/users pages remain localStorage-only. One doctor per seeded specialty, so `باطنية` correctly shows one doctor |
| 2026-12-06 | PG single source of truth (Part 3) | Legacy ClinicWeb admin bridge: added `js/core/api.js` (sync `/api/health` probe, JWT session, hydrate clinics/specialties/doctors/patients/appointments, write-through POST/PUT/PATCH/DELETE); wired `clinics.html`, `doctors.html`, `appointments.html`, `online.html`, `login.html`; `seed.js` skipped in server mode; reception `regStatus` derived from `GET /appointments?source=online&regStatus=incomplete`; local-only no-show sweep and invoice fee gate disabled in server mode; doctor form hides columns absent from PostgreSQL; appointment save uses the server id | `node --check` all changed JS; Node harnesses (mapping/write-through/status/reschedule/session-safety/reception derivation) PASS; live via Vite proxy: clinic+doctor create→edit→deactivate reflected in `/api/public/doctors`, public booking appears `source=online`, cancel persists, reception catalog+cancel OK; dev DB restored to seed baseline; `test/smoke.mjs` untouched | Part 4 runs typecheck/build/lint/format:check/`npm test`/frontend build and commits; known gaps: `book.html` local-only, patients completion/billing not wired, admin legacy PERMS hides status buttons |
| 2026-12-05 | Public catalog unification (pass 5) | Root cause: `Clinics`/`doctors` admin pages read localStorage demo seed while `/api/public/doctors` read Postgres, which only had `Dr. Seed`. Added `active` to `clinics`/`doctors` + migration `1796130000000-AddCatalogActive`; `listDoctors()` returns real active clinics/specialties/services and doctors with `clinic`/`clinicId`/`specialty`/`specialtyId` (department list falls back to clinics when no specialties); `book()` resolves `deptAr` by clinic name then specialty name, rejects inactive doctors; `run-seed.ts` idempotently seeds the 3 legacy demo clinics/specialties/doctors and adopts `Dr. Seed` so the `doctor` user keeps its id | npm test ALL PASSED (public-site.catalog 30/30, public-site 22/22, matrix 711/711, all suites); typecheck 0; build ok; lint 0; format:check pass; frontend build ok | New `test/integration/public-site.catalog.mjs`; smoke.mjs untouched; legacy ClinicWeb admin remains localStorage-only (P11 migration) |
| 2026-12-05 | Public site ↔ backend wiring | `GET /api/public/doctors` returns real site/services/specialties/doctors; `POST /api/public/book` accepts the site payload (`mobile`, `deptAr`, `doctorAr`, `period`) and finds the first free 30-min slot (14 days, Friday closed), persisting patient + online appointment in one transaction with unique-slot retry; JSX `preserveAspectRatio`/`referrerPolicy`/`defaultChecked`; chat uses optional `window.NABD_CHAT_API` instead of missing `/api/chat` | npm test ALL PASSED (public-site 22/22, matrix 711/711, all suites); typecheck 0; build ok; lint 0; format:check pass; migration:check no drift; frontend build ok; browser check 0 console errors, depts/doctors/services rendered, booking toast ok | smoke.mjs untouched |
| 2026-12-03 | Security audit remediation (pass 3) | Fail-closed doctor scoping for appointments/visits/patients/timeline/documents; patient create whitelist + length caps; role-scoped notification mark-read; JWT `doctorId` read from DB; booking/slots/purchasing-date/interaction validation; rx cancel row lock; baseline security headers + socket CORS; purchasing entities added to `ALL_ENTITIES` and purchase `paid` persisted; scheduler failures logged; frontend demo clinical seed skipped under server auth | npm test ALL PASSED (unit 65/65, matrix 711/711, security.regressions 25/25, purchasing.payments 15/15, all suites); typecheck 0; build ok; lint 0; format:check pass; migration:check no drift; frontend build ok | commits 9a1e10a, 487de74, 314edaf, b2b83e5, ee5372b, e9fdc3a, ca6b4ef, 5209853; smoke.mjs untouched |
| 2026-12-02 | P0/P1/P2 remediation (pass 2) | Payment ledger (`payments` columns/entity, FOR UPDATE insert, invoice total/sum/net unchanged, paid/remaining exposed, idempotent replay); `patients.national_id` column/entity/persistence + mapper round-trip; notification list cap 1..200; single validated JWT secret shared by App/Auth/Realtime; `.env.example` CORS_ORIGIN/DISABLE_SCHEDULER; frontend idempotency keys + single-flight + server-auth guard + escape aliases | npm test ALL PASSED (unit 65/65, matrix 711/711, all suites); typecheck 0; build ok; lint 0; format:check pass; migration:check no drift; frontend build ok | commits c06bf8d, 9a75acd, 6a29a72, 92c7795, a7f9116, 039c05b; smoke.mjs untouched |
| 2026-12-01 | P2 #10-#12 | Frontend logout helper, escapeHtml helper, high-traffic DB indexes migration | npm test ALL PASSED; frontend build ok; typecheck 0; lint 0; format:check pass; migration:check no drift | commit dc51feb |
| 2026-12-01 | P1 #5-#9 | Payment idempotency (optional key), seed lab/pharmacist/purchasing, USE_SERVER default true, CORS_ORIGIN + shutdown hooks, pagination caps | npm test ALL PASSED; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | commit 73f5834 |
| 2026-12-01 | P0 #1-#4 | JWT_SECRET production fail-fast + .env.example; DISABLE_SCHEDULER normalized helper; auth accessToken contract; @Perm on notifications; matrix updated | npm test ALL PASSED; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | commit 44ae7fb; smoke.mjs untouched |
| 2026-11-30 | P11+P12 (Steps 59-73) | Frontend API client, import tool, Docker, Redis, security, privacy, backup, observability, load testing, deployment, documentation | npm test ALL PASSED; migration:check no drift | Steps 59-73 DONE; many UNVERIFIED ops items |
| 2026-11-30 | P8+P9+P10 (Steps 46-58) | Notifications, templates, tasks, documents, timeline, audit, retention, storage, image upload, malware scanning | npm test ALL PASSED; migration:check no drift | Steps 46-58 DONE; open questions Q6/Q7 documented |
| 2026-11-30 | P6+P7 (Steps 40-45) | Integrity audit, suppliers/supplies, purchase orders, supplier payments, consumption, PO print | npm test ALL PASSED; migration:check no drift | Steps 40-45 DONE; open questions Q1/Q3 documented |
| 2026-11-29 | P5.6 (Step 33) | Audited amendment after approval (lab.override/admin), reason 10-300, audit_log row lab.amend, amendedAt/By/Count, lab_amended notification, report marker | lab.amend.mjs 16/0; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | Step 33 DONE; commit bbebeed |
| 2026-11-29 | P5.5 (Step 32) | GET /visits/:id/lab, GET /lab/:id/report (lab.print), snapshot preservation, foreign doctor 404; role negatives | lab.report.mjs 12/0; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | Step 32 DONE; commit 159cd11 |
| 2026-11-29 | P5.4 (Step 31) | Results entry (draft), server-side flags, approve -> مكتمل, lab_done notification, OCC stale, role negatives; migration 1795109000000 | lab.workflow.mjs 17/0; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | Step 31 DONE; commit c05e90e |
| 2026-11-29 | P5.3 (Step 30) | Lab queue: GET /lab/requests + /lab root (lab perm, urgent-first keyset, filters/pagination), GET /visits/:id/lab, receive (new->run) and cancel (new/run->cancelled) with invoice lab-line rebuild, realtime after commit | lab.queue.mjs 18/0; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | Step 30 DONE; commit 007385e |
| 2026-11-26 | P4.2 (Step 20) | Batch receive: FOR UPDATE + ON CONFLICT upsert on uq_med_batch_lot, stock recompute, idempotency_keys + IdempotencyService, CHECK qty/stock >= 0, invariant script | step-20 53/53; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | Reviewer PASS; commit dbcbc57 |
| 2026-11-26 | P4.1 (Step 19) | Medicines catalog: CRUD, identity key, filters/pagination, summary, med_batches/stock_movements tables | step-19 23/23; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | Reviewer PASS; commit de3ab81 |
| 2026-11-26 | P3.10 | Daily summary endpoint GET /reports/daily: SQL aggregation, clinic-TZ collected, byDoctor, payments/refunds/expenses tables; tests green (27/0) | daily-summary 27/0; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift | Reviewer PASS (round 4); commit e833374
| 2026-11-26 | P3.9 | Printable slip & patient card data endpoints: GET /appointments/:id/slip, GET /patients/:id/card; added patients.address column + migration; field filtering, doctor scoping, norm-column sanitization, up to 5 upcoming active appointments | print-slip-card 37/0; typecheck 0; build ok; lint 0; format:check pass; migration:check no drift; npm test ALL PASSED | Reviewer PASS (round 2); audit via Logger (no audit_log table) — open question; commit 9e40d00 |
| 2026-11-21 | P2.1 + baseline | Added `test/smoke.mjs` (23 assertions) to close the P1 baseline gap; typed ESLint cleanup in `src` (0 errors/0 warnings, unsafe-rule suppressions removed); catalog/brand GETs now carry `@Perm`; root `.gitignore`; initialized git baseline (commit 82dc3c0) | smoke 23/23; full `npm test` ALL PASSED | Step 1 DONE; extended P1 domain remains out of scaffold; reviewer PASS (round 2); CI UNVERIFIED on GitHub |
| 2026-11-20 | P2.4 | Refresh/logout: 15m access JWT, SHA-256-hashed rotating refresh tokens in `sessions`, cookie `nabd_rt`, reuse/family revocation, logout/logout-all, cleanup, session-security migration (indexes + users trigger) | auth.refresh 34/34, visits-billing 15/15 | Reviewer PASS (round 2); no git repo -> no commit |
| 2026-11-20 | P2.5 | Test infra: unit tests 37/37, integration runner (throwaway DB, migrations, seed, free port, sequential tests, cleanup), env-configurable throttles, throttle.mjs 10/10, public-booking-race.mjs 8/8 201 with DB uniqueness | npm test ALL PASSED | Reviewer PASS (big-pickle); no git repo -> no commit |
| 2026-11-21 | P2.6 | CI workflow: triggers, concurrency, permissions, postgres service, 9 steps incl. lint/format-check/migration-run/migration-check | YAML validated, scripts/paths verified | Reviewer PASS (round 2); UNVERIFIED on GitHub; no git repo -> no commit |
| 2026-11-21 | P2.7 | Structured logging (nestjs-pino), requestId, /api/health + /api/ready, redaction, security warns | typecheck 0, unit 39/39, npm test ALL PASSED (logging 25/25) | Reviewer PASS (round 4); no git repo -> no commit |
| 2026-11-21 | P2.8 | ESLint v9 flat config + Prettier; 29 justified no-explicit-any disables; lint exit 0, format:check pass | typecheck 0, build ok, test:unit 39/39, npm test ALL PASSED | Reviewer PASS; no git repo -> no commit |
| 2026-11-21 | P3.1 | Settings API (brand GET/PUT, public), validation, outsideHours, broadcast, SlotsService integration, socket test | settings 18/18; typecheck 0; lint exit 0 | Reviewer PASS; audit via Logger (no audit_log table); no git repo -> no commit |
| 2026-11-21 | P3.2 | Keyset pagination (opt-in), filters, doctor scoping, Deprecation header, migration indexes, EXPLAIN index scan on 50k rows | pagination 32/32; typecheck 0; lint exit 0 | Reviewer PASS; no git repo -> no commit |
| 2026-11-19 | P1 | Core completed (auth, users, catalog, patients, appointments, booking, visits, billing, realtime) + fixed concurrent “حضر” race condition | 21/21 ✅ on PG16 | Test requires a clean database (addressed in P2.5) |

---

## 15) Reference Commands

```bash
docker compose up -d                       # PostgreSQL
cp .env.example .env && npm ci
npm run build && npm run seed              # SEED_DEMO=1 for demo accounts (development only)
npm run start:dev
BASE=http://localhost:3000 npm test        # against a clean database until P2.5 is completed
```

> Reference repository: frontend in `frontend/` (business rules in `public/ClinicWeb/js/` and `docs/ClinicWeb-README.txt`), backend in `nabd-backend/`.
