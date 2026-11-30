# STEPS 21–33 SPEC — Pharmacy (P4.3–P4.9) and Lab (P5.1–P5.6)

Place at `.opencode/prompts/steps-21-33.md`. Read `AGENTS.md` first (invariants win over this file).

## 0. Protocol (unchanged from `steps-11-20.md` §0 — re-read its Gate and Rules; they apply verbatim)

**Precondition:** `.opencode/plans/steps-11-20.state.md` shows steps 11–20 DONE; `npm test`, `lint`, `format:check`, `migration:check` green on a clean checkout. Otherwise STOP.
**One step per turn (21 → 33), then STOP and wait for the human to say `NEXT`.** State file: `.opencode/plans/steps-21-33.state.md` (`step | title | status | commit | notes`), updated last.
Gate recap: typecheck, build, lint, format:check, `npm test`, `migration:check`, `git diff --stat -- test/smoke.mjs` empty, `@reviewer` PASS, one commit `<type>(<scope>): step-NN <title>`, never push, report `DONE | files | commands+results | tests added | risks/open questions`.

### Extra rules for this file (money/stock/clinical data)
- **Human reviews every diff in steps 23, 31, 33 line by line.** Say so in the report.
- **Permission expectations come from `src/common/permissions.ts`, never from memory.** Each integration file asserts allowed AND denied for every role (admin, reception, doctor, pharmacist, lab, purchasing, anonymous).
- **Permission matrix harness (created in step 21, extended by EVERY later step in the project):** `test/integration/permissions.matrix.mjs` holds a table `{method, path, perm|public, doctorScoped?, bodyFactory?}` and, for each row × each role, asserts 401/403/404 vs success according to `PERMS`. A new route is not DONE until it has a matrix row.
- **Clinical data leaves the API only via `filterFields` + doctor scoping.** Resources of another doctor -> 404.
- **Shared invoice-line service:** step 23 creates `InvoicesService.rebuildAutoLines(tx, visitId, src, lines)` (src ∈ `'visit'|'rx'|'lab'`). It replaces ONLY lines of that `src`, recomputes `sum/net` with 2-decimal rounding via a pure function, bumps `version`, and does nothing if the invoice `situation='مغلقة'`. Step 29 reuses it. Unit-test the pure calculator.
- All stock/money writes: `ds.transaction` + `FOR UPDATE`, lock ordering = ascending ids (avoid deadlocks), realtime/notification emission after commit, and the `IdempotencyService` from step 20 where stated.
- Test calendar days: offsets 12–27, unique per file; past/odd rows via `TEST_DATABASE_URL`.
- Cite the frontend (`grep -rl` under `nabd-react/public/ClinicWeb/js/`) for each business rule. Contradiction or gap -> STOP and ask with a proposed default.

---

## STEP 21 — P4.3 Create prescription (+ permission matrix harness)  (effort: high)
**SCOPE:** `src/pharmacy/rx/**` (new), `src/entities/clinical.entities.ts` (typed item interface only), `src/realtime/realtime.gateway.ts` (AUDIENCE `prescriptions`), `test/integration/permissions.matrix.mjs` (new), `test/integration/rx.create.mjs`, `DESIGN.md`.
**Endpoint:** `POST /visits/:id/rx` (`@Perm('visit.write')`; doctor must own the visit; visit status `جارٍ`, else 409 `visit_closed`). Body `{ items:[{medicineId, units, freq, days, note?}], confirmAllergy? }`, 1–30 items, `units/freq/days` positive ints with sane caps (cite frontend), no duplicate `medicineId`.
**Rules:** `qty = units × freq × days` computed server-side (client `qty` rejected). Snapshot `name, strength, form, price` from the medicine at order time. Inactive medicine -> 409 `medicine_inactive`. A medicine whose ONLY stock is expired -> 409 `expired_stock` (zero stock is allowed; the pharmacist handles shortages — cite frontend). **Allergy check:** normalize (`norm`) patient `allergies` and each medicine's `allergyKeys`, tokenize on commas/spaces/Arabic comma `،`, match on whole tokens; hits returned as `allergyHits:[{medicineId, key}]`; without `confirmAllergy:true` -> 409 `allergy_confirm_required` (details.hits) and NOTHING is saved. Create the prescription (`status 'جديدة'`), notification `rx_new` for the pharmacist role, realtime upsert to `role:pharmacist`, `role:admin` and the doctor room, after commit.
**Matrix harness:** build `permissions.matrix.mjs` now, covering all routes that exist today (steps 1–21) — it is the safety net for the rest of the project. Include `doctorScoped` rows that call with another doctor's resource id expecting 404.
**Tests:** happy path with qty math; allergy flow (409 then 201 with confirm); closed visit; foreign doctor (404); expired-only stock; inactive medicine; qty tampering rejected; non-doctor roles 403; matrix passes.
**Commit:** `feat(rx): step-21 prescription creation and permission matrix`

## STEP 22 — P4.4 Pharmacy queue  (effort: medium)
**SCOPE:** `src/pharmacy/rx/**`, matrix, tests, `DESIGN.md`.
**Endpoints:** `GET /rx?status=&cursor=&limit=` (`@Perm('rx')`: admin, pharmacist; keyset envelope, oldest first; default statuses `جديدة` + `مصروفة جزئياً`; `status=all` allowed). Item shape: `{id, visitId, date, status, doctorName, patient:{name, age, gender, allergies}, diagnosis, items:[...], createdAt}`. `GET /visits/:id/rx` (`@Perm('visit')`: doctor own / admin) lists a visit's prescriptions.
**Privacy:** patient block is exactly name/age/gender/allergies (age computed from `birth` in clinic TZ, null if unknown); `diagnosis` taken through `filterFields('visit', role, …)`; no mobile, address, notes, vitals, history, complaint. Assert by deep key whitelist in the test.
**Tests:** ordering; default status filter; pagination; whitelist test; reception/lab/doctor/purchasing 403 on `/rx`; doctor gets only own via `/visits/:id/rx`, foreign 404.
**Commit:** `feat(rx): step-22 pharmacy queue`

## STEP 23 — P4.5 Dispense (FIFO)  (effort: max) ⚠ human reviews every line
**SCOPE:** `src/pharmacy/rx/**`, `src/billing/invoices.service.ts` (new, pure calculator + `rebuildAutoLines`), `src/common/idempotency/**` (reuse), matrix, tests, `DESIGN.md`.
**Read first (parallel) and cite:** Prescription/Medicine/MedBatch/StockMovement/Invoice entities, `src/visits/**`, the frontend rx + medicines scripts.
**Contract:** `POST /rx/:id/dispense` (`@Perm('rx.dispense')`: pharmacist only), header `Idempotency-Key` REQUIRED, body `{ items:[{medicineId, qty}], confirmAllergy? }` (qty ≤ remaining undispensed qty of that item).
**One transaction:**
1. Lock the prescription (`FOR UPDATE`); status `ملغاة` or fully dispensed -> 409 `rx_not_dispensable`.
2. For each item (ascending medicineId) lock that medicine's non-expired batches `ORDER BY expiry ASC, id ASC FOR UPDATE`; consume oldest-expiry first. Not enough valid qty -> 409 `insufficient_stock` (details: medicineId, available, requested) and NOTHING changes.
3. Allergy: if patient allergies match the medicine and `confirmAllergy!==true` -> 409 `allergy_confirm_required`.
4. Write `stock_movements(kind='dispense', qty, refId=rxId)` per batch consumed; update batch qty; `medicines.stock = SUM(batches)`.
5. Update `items[].dispensed` and `items[].batches[{batchId,lot,qty}]`; status `مصروفة` (all items complete) or `مصروفة جزئياً`; set `dispensedBy/At`.
6. `InvoicesService.rebuildAutoLines(tx, visitId, 'rx', lines)` from what was ACTUALLY dispensed (qty × price snapshot). Closed invoice untouched.
7. Notifications: doctor `rx_dispensed`; pharmacist role `low_stock` only when stock crosses from above to at/below `minStock`.
After commit: realtime events. Wrap everything in the idempotency service (replay returns the original response).
**Tests (all):** happy; partial then completion; expired batch skipped; insufficient stock leaves batch qty, stock and movements byte-identical (assert via SQL before/after); allergy flow; closed invoice untouched while open invoice updated; role negatives; **concurrency:** two parallel dispenses of the same prescription -> exactly one success; two parallel dispenses of different prescriptions competing for the last units -> stock never negative and invariant holds; 5 parallel identical requests with one Idempotency-Key -> one set of movements. After concurrency tests run `scripts/check-stock-invariant.mjs` (exit 0). Unit tests for the invoice calculator (rounding edge cases such as 0.1+0.2, 33.335).
**Report includes:** invariant script output and the SQL used to consume batches.
**Commit:** `feat(rx): step-23 FIFO dispensing`

## STEP 24 — P4.6 Cancel prescription  (effort: medium)
**SCOPE:** `src/pharmacy/rx/**`, matrix, tests.
**Endpoint:** `POST /rx/:id/cancel` body `{reason}` (3–200 chars). Who may cancel (doctor owner, pharmacist, or both) — cite the frontend; default doctor owner while `جديدة`, pharmacist while `جديدة`. Only when NOTHING was dispensed (`status='جديدة'`); otherwise 409 `rx_has_dispensed` and a note that returns are **open question Q5 (not implemented)**. Effects: status `ملغاة`, remove `src='rx'` lines from an OPEN invoice via `rebuildAutoLines`, notification to the other party, audit `rx.cancel`.
**Tests:** each allowed canceller; dispensed -> 409; cancelled can't be dispensed; invoice lines removed only when open; foreign doctor 404.
**Commit:** `feat(rx): step-24 cancel prescription`

## STEP 25 — P4.7 Labels and print data  (effort: low)
**SCOPE:** `src/pharmacy/rx/**`, matrix, tests.
**Endpoints:** `GET /rx/:id/labels` (`@Perm('rx.dispense','rx')` -> pharmacist/admin): only DISPENSED items: `{patientName, medicine, strength, form, dosageText, days, note, dispensedAt, lot}` (compose `dosageText` from units/freq exactly like the frontend; cite). `GET /rx/:id/print` (`@Perm('rx.print')`: admin, pharmacist, doctor): `{clinic brand, doctor, patient (filtered by role), diagnosis (filtered), items, status, date}`; doctor only own (404 otherwise). Audit `rx.print`.
**Tests:** labels exclude undispensed items; role matrix (reception/lab/purchasing 403); doctor foreign 404; patient fields per role.
**Commit:** `feat(rx): step-25 labels and print data`

## STEP 26 — P4.8 Expiry job  (effort: high)
**SCOPE:** `src/pharmacy/expiry.service.ts`, `src/admin/**` (manual trigger), tests, `DESIGN.md`.
**Behavior (daily 00:30 clinic TZ, `DISABLE_SCHEDULER` honored, `pg_try_advisory_xact_lock`, idempotent):**
1. Batches with `qty>0 AND expiry < today`: one `stock_movements(kind='expire', qty=<removed qty>)`, set batch `qty=0`, recompute `medicines.stock`. Keep the batch row (history).
2. Warning notifications to the pharmacist role for batches expiring within `settings.pharmacy.expiryWarnDays`, DEDUPED per (batch, threshold) — store a dedupe key in the notification payload and check before inserting.
3. Result `{expired:n, warned:m}` + audit `pharmacy.expiry.run`; realtime after commit.
Manual trigger `POST /admin/jobs/expiry` (admin).
**Tests (direct DB inserts):** expired batch zeroed with one movement and stock recomputed; second run no-op; non-expired untouched; warning created once across two runs; concurrent 5 triggers don't double-expire; invariant script exit 0.
**Commit:** `feat(pharmacy): step-26 expiry job`

## STEP 27 — P4.9 Drug interactions  (effort: high)
**SCOPE:** `src/pharmacy/interactions/**`, entity `drug_interactions(id, keyA, keyB, severity 'warn'|'severe', note)` with a unique index on the ordered pair, a NEW migration, `scripts/seed-interactions` data file, rx creation hook, matrix, tests.
**Source of truth:** the frontend interactions script (cite). Port its data VERBATIM into a versioned seed JSON (`src/pharmacy/interactions/interactions.seed.json`) with a unit test asserting the entry count equals the frontend's. Matching logic (substring vs token, normalization) must replicate the frontend's — cite the function; do not "improve" it.
**Behavior:** at `POST /visits/:id/rx`, compute interacting pairs among the items; response includes `interactions:[{a,b,severity,note}]`. `warn` is informational; `severe` without `confirmInteraction:true` -> 409 `interaction_confirm_required` and nothing saved. `GET /interactions` (`@Perm('medicines')`) read-only list; `POST/PATCH/DELETE /interactions` (`@Perm('manage')`).
**Tests:** unit for matching; severe blocks until confirmed; warn passes with info; admin CRUD, others 403; allergy and interaction confirmations compose (both required when both apply).
**Commit:** `feat(rx): step-27 drug interactions`

## STEP 28 — P5.1 Lab test catalog  (effort: medium)
**SCOPE:** `src/lab/catalog/**`, entity change (`identityKey`), a NEW migration, matrix, tests.
**Endpoints:** `GET /lab/tests` (`@Perm('labtests')`: admin, lab; keyset; filters `q,category,active`), `POST/PATCH /lab/tests` (`@Perm('labtests.write')`: lab), `GET /lab/catalog` (`@Perm('visit')`, doctors/admin: ACTIVE tests with `{id,name,category,unit,kind,price}` only — no reference ranges needed for ordering; cite frontend).
**Rules:** `kind 'number'` requires numeric `low`/`high` with `low<=high` (strings stored); `'text'` ignores them. `price` 0–100000, 2 decimals. Unique active identity via `identityKey = norm(name)|norm(category)` with a partial unique index declared on the entity (no hand-made expression indexes). No hard delete; deactivate. Price/range changes audited.
**Tests:** validation matrix; identity uniqueness incl. Arabic variants; doctor sees catalog but not `/lab/tests`; reception/pharmacist/purchasing 403; concurrent duplicate creates -> one 201.
**Commit:** `feat(lab): step-28 test catalog`

## STEP 29 — P5.2 Lab request  (effort: high)
**SCOPE:** `src/lab/requests/**`, `src/billing/invoices.service.ts` (reuse), realtime AUDIENCE for `lab_requests`, matrix, tests.
**Endpoint:** `POST /visits/:id/lab` (`@Perm('visit.write')`, doctor owns visit, status `جارٍ`). Body `{priority:'عادي'|'مستعجل', clinical?:string≤1000, tests:[{testId}]}`, 1–40 tests, no duplicates, only ACTIVE tests. **Snapshot** `name, unit, low, high, kind, price` into `items` so later catalog edits never change old requests. Create `lab_requests` (`status 'جديد'`), rebuild the invoice lines via `rebuildAutoLines(tx, visitId, 'lab', <all lines of non-cancelled lab requests of the visit>)`, notification `lab_new` to role lab, realtime to `role:lab`, `role:admin`, doctor room (after commit).
**Tests:** snapshot immutability (change catalog price afterwards, request unchanged); invoice lines added (open) / untouched (closed); inactive/duplicate test rejected; urgent flag stored; foreign doctor 404; other roles 403.
**Commit:** `feat(lab): step-29 lab requests`

## STEP 30 — P5.3 Lab queue  (effort: medium)
**SCOPE:** `src/lab/requests/**`, matrix, tests.
**Endpoints:** `GET /lab?status=&cursor=&limit=` (`@Perm('lab')`: admin, lab): default statuses `جديد` + `قيد التنفيذ`; ordering **urgent first, then oldest** via a stable keyset (priority rank, createdAt, id). Item: `{id, visitId, date, status, priority, clinical, doctorName, patient:{name, age, gender}, items:[{name, unit, kind}]}` — **no** allergies, diagnosis, mobile or history for the lab role. `GET /visits/:id/lab` (`@Perm('visit')`: doctor own / admin).
**Tests:** ordering with mixed priorities and ages across pages; whitelist assertion (lab never sees allergies/diagnosis); denied roles; doctor own vs foreign.
**Commit:** `feat(lab): step-30 lab queue`

## STEP 31 — P5.4 Lab workflow  (effort: max) ⚠ human reviews every line
**SCOPE:** `src/lab/requests/**`, `src/lab/flagging.ts` (pure), entity change (`version` on `lab_requests`) + NEW migration, matrix, tests.
**Transitions (table-driven, unit-tested):** `جديد -> قيد التنفيذ` (receive sample), `قيد التنفيذ -> مكتمل` (approve), `جديد|قيد التنفيذ -> ملغي` (cancel; who — cite frontend). All with OCC `version`; stale -> 409 `stale`.
**Endpoints (`@Perm('lab.results')`: lab):** `PATCH /lab/:id/receive`; `PUT /lab/:id/results` body `{items:[{testId, result}], version}` saves a DRAFT (partial allowed, status unchanged); `POST /lab/:id/approve` body `{version}`.
**Rules:** approve requires every item to have a result; `kind 'number'` results must parse as finite numbers (accept Arabic-Indic digits and decimal comma, normalize), `'text'` non-empty ≤ 500. **Flags are computed on the server** from the SNAPSHOT range: `'طبيعي'|'مرتفع'|'منخفض'` with inclusive bounds; any client-sent flag is ignored/rejected. Set `doneAt/doneBy`. Cancel removes `lab` lines from an OPEN invoice. Edits after `مكتمل` are NOT allowed here (step 33).
**Tests:** unit for flagging (boundaries, missing bounds, text kind, Arabic digits) and the transition table; integration for the whole flow; stale version 409; approve with a missing result 400 `results_incomplete`; client flag ignored; two parallel approves -> one success; reception/doctor/pharmacist/purchasing 403 on every route; admin cannot enter results.
**Commit:** `feat(lab): step-31 lab workflow with server-side flags`

## STEP 32 — P5.5 Doctor notification and report  (effort: medium)
**SCOPE:** `src/lab/requests/**`, notifications, matrix, tests.
**Behavior:** on approve (inside the service, notification created in the same transaction, emitted after commit): `lab_done` for `targetDoctorId`, realtime to the doctor room, `role:admin` and `role:lab`. `GET /lab/:id/report` (`@Perm('lab.print')`: admin, lab, doctor) only when status `مكتمل` else 409 `lab_not_approved`: `{clinic brand, patient (filtered per role: lab = name/birth/gender only), doctorName, requestedAt, doneAt, doneBy, priority, items:[{name, unit, result, low, high, flag}]}` from snapshots. Doctor only own requests (404 otherwise). Audit `lab.report.view`.
**Tests:** notification created and received on the doctor's socket; report unavailable before approval; field filtering per role; foreign doctor 404; reception/pharmacist/purchasing 403.
**Commit:** `feat(lab): step-32 doctor notification and report`

## STEP 33 — P5.6 Audited amendment after approval  (effort: max) ⚠ human reviews every line
**SCOPE:** `src/lab/requests/**`, `src/audit/**` (minimal typed helper if absent), entity columns `amendedAt, amendedBy, amendCount` + NEW migration, matrix, tests.
**Rule:** results of a `مكتمل` request can only be changed by a holder of `lab.override` (admin per `PERMS` — verify; if the frontend says otherwise, STOP and ask). `PUT /lab/:id/results` on a completed request requires `{reason (10–300 chars), items, version}`. In ONE transaction: re-compute flags server-side, store the new items, set `amendedAt/By`, `amendCount+1`, and write an audit row `lab.amend` whose meta contains `{requestId, reason, changes:[{testId, from, to, flagFrom, flagTo}]}` (no patient identifiers beyond ids). Notify the doctor (`lab_amended`) after commit. The report endpoint exposes `amended:true, amendedAt` and never hides the original values from the audit trail.
**Tests:** lab role -> 403 on a completed request; admin without reason 400; admin with reason succeeds and the audit row contains the exact diff; no-op amendment (identical values) rejected 400 `no_changes`; stale version 409; doctor notified; report shows the marker; concurrent amendments -> one wins, other 409.
**Commit:** `feat(lab): step-33 audited amendment after approval`

---

## Final report after step 33
`.opencode/plans/steps-21-33.final.md` (≤ 60 lines): per step commit hash, tests added, deviations with reasons, ALL open questions (returns Q5, who may cancel rx/lab, frontend contradictions). Update `BACKEND_MASTER_PLAN.md` §9/§14: mark P4.3–P4.9 and P5.1–P5.6 `[x]` only if gates truly passed. Run `scripts/check-stock-invariant.mjs` once more and include the output. STOP.
