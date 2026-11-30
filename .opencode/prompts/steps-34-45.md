# STEPS 34–45 SPEC — Finance & Cash (P6.1–P6.7) and Purchasing (P7.1–P7.5)

Place at `.opencode/prompts/steps-34-45.md`. Read `AGENTS.md` first (invariants win).

## 0. Protocol (identical to `steps-11-20.md` §0 and `steps-21-33.md` §0 "Extra rules" — re-read both; they apply verbatim)

**Precondition:** `.opencode/plans/steps-21-33.state.md` shows 21–33 DONE; full gate green on a clean checkout. Otherwise STOP.
**One step per turn (34 → 45), then STOP and wait for `NEXT`.** State file: `.opencode/plans/steps-34-45.state.md`.

### Human decisions needed BEFORE this file (ask the human if the answer is not written in `BACKEND_MASTER_PLAN.md` §13)
- **Q3** currency/VAT/rounding — default used here: single currency, **no VAT**, 2-decimal rounding.
- **Q1** single clinic vs branches — default: single clinic. If the answer is "branches", STOP: this file's schema would need a `branchId` everywhere.
- Whether supplier payments belong in the cashier's daily cash close — default used here: **NO**, separate ledger (step 43).

### Rules specific to money (apply to EVERY step here — they are the reason this file exists)
1. **Money math lives in ONE pure module** `src/billing/money.ts` (`round2`, `add`, `sub`, `mul`, `sumLines`, `net`). No inline `*100/100` elsewhere. Unit tests with adversarial values (`0.1+0.2`, `1.005`, `33.335`, `-0.0`, `1e6` caps, string inputs rejected).
2. Every mutation of an invoice/payment/refund/expense/purchase runs in `ds.transaction` with `FOR UPDATE` on the parent row (invoice, purchase, supply). Locks are taken in ascending id order.
3. Every money-moving POST takes the `Idempotency-Key` header (REQUIRED) through `IdempotencyService`.
4. Amounts: positive numbers, max 2 decimals (`@IsNumber({maxDecimalPlaces:2})`), upper cap 1,000,000 per operation; reject `NaN/Infinity/negative/zero`.
5. **Closed things never change:** a closed cash-close's movements and a closed invoice are immutable except through the explicit audited reopen paths below.
6. After any money step, run the invariant SQL (step 40 formalizes it) in the tests and require zero mismatches.
7. Extend `permissions.matrix.mjs` for every route; derive expectations from `PERMS`.

---

## STEP 34 — P6.1 Invoices: manual, discount, close/reopen, recalc  (effort: max)
**SCOPE:** `src/billing/**`, `src/billing/money.ts` (new), entity columns (`refunded numeric default 0`, `closedAt`, `closedBy`), NEW migration, matrix, tests, `DESIGN.md`.
**Schema decision:** `net = sum − discount − (paid − refunded)`; `situation 'مغلقة'` iff `net <= 0` AND explicitly closed (cite frontend for whether closing is automatic when net reaches 0 or manual — default: automatic at net 0, plus a manual close allowed only when net = 0).
**Endpoints**
- `POST /invoices` (`@Perm('invoices.write')`: reception): `{patientId, visitId?, items:[{name ≤120, price, qty int 1–999}]}` ≤ 50 lines, all `src:'manual'`. `visitId` is unique per invoice (409 `invoice_exists_for_visit`).
- `PATCH /invoices/:id/items` body `{items, version}`: replaces ONLY `src:'manual'` lines; auto lines (`visit|rx|lab`) are never editable by hand (400 `auto_lines_locked`). Invoice must be open.
- `PUT /invoices/:id/discount` body `{amount, version}`: `0 <= amount <= sum`; max percentage from `settings.billing.maxDiscountPct` (default 100, add to `PUT /settings/billing` validation 0–100). Audit `invoice.discount`.
- `POST /invoices/:id/close` (net must be 0 else 409 `invoice_not_settled`) and `POST /invoices/:id/reopen` body `{reason 10–200}` (audited, notifies admin).
- `POST /invoices/:id/recalc`: rebuilds ALL auto lines from source records (visit fee via `billing.visitServiceId`, dispensed rx, non-cancelled lab) idempotently; refuses closed invoices (409 `invoice_closed`).
- `GET /invoices` keeps the existing array shape for today's callers; add opt-in keyset pagination (`limit`/`cursor`) and filters `dateFrom,dateTo,situation,patientId`.
**All writes use OCC `version` -> 409 `stale`.**
**Tests:** unit for `money.ts` and the net formula; manual create/edit; auto-lines locked; discount bounds (pct cap enforced); close only at net 0; reopen needs reason + audit; recalc idempotent (run twice, identical) and equals lines built incrementally by rx/lab steps; closed invoice rejects every mutation; stale versions; doctor/pharmacist/lab/purchasing 403; admin read-only; **concurrency:** two parallel item edits -> one 200, one 409.
**Commit:** `feat(billing): step-34 invoice lifecycle and money module`

## STEP 35 — P6.2 Gapless receipt numbers  (effort: max)
**SCOPE:** `src/billing/counters.service.ts` (new), entities (`counters`, `receiptNo` on `payments`), NEW migration with backfill, payment endpoint, matrix, tests.
**Design (follow exactly):** table `counters(key text primary key, value int not null)`. Allocation inside the SAME transaction that inserts the receipt: `INSERT INTO counters(key,value) VALUES ($1,1) ON CONFLICT (key) DO UPDATE SET value = counters.value + 1 RETURNING value`. The row lock is held until commit, so numbers are serialized and a rollback consumes nothing (gapless). Do NOT use sequences. Keys: `receipt:payment` now; later `receipt:refund`, `receipt:expense`, `receipt:close`, `receipt:purchase_payment`.
**Schema:** `payments.receiptNo int not null` with `UNIQUE(receiptNo)`. Migration backfills existing payments in `id` order, then seeds `counters('receipt:payment')` to the max.
**Endpoints:** modify `POST /invoices/:id/payments` to allocate `receiptNo` and require `Idempotency-Key`; add `GET /receipts/payment/:id` (`@Perm('invoices')`) returning print data `{clinic brand, receiptNo, date, patientName, invoiceId, amount, method, cashierName, remaining}`.
**Tests:** **50 parallel payments on 50 different invoices -> receipt numbers are exactly 1..N with no duplicates and no gaps** (assert via SQL); a payment rejected for overpay (400/409) does not consume a number (assert counter value); replay with the same Idempotency-Key returns the same receipt without a second row; role matrix.
**Commit:** `feat(billing): step-35 gapless receipt numbering`

## STEP 36 — P6.3 Refunds  (effort: max)
**SCOPE:** `src/billing/refunds/**`, entity `refunds.receiptNo`, NEW migration, matrix, tests.
**Endpoint:** `POST /invoices/:id/refunds` (`@Perm('cash.write')`: reception) body `{amount, reason 3–200}`, `Idempotency-Key` REQUIRED. Transaction: lock invoice; `amount <= paid − refunded` else 409 `refund_exceeds_paid` (details: refundable); insert refund with `receiptNo` from `receipt:refund`; `invoice.refunded += amount`; recompute `net` and `situation` (a refund can reopen an invoice); bump `version`; audit `refund.create`. `GET /receipts/refund/:id` print data.
**Tests:** partial and full refunds; cumulative cap (second refund beyond remaining -> 409); reason required; refund on an invoice with no payment 409; net/situation recomputed; **two parallel refunds racing for the remaining amount -> exactly one succeeds**; idempotent replay; receipt numbers gapless; role matrix (admin read-only: GET receipts only).
**Commit:** `feat(billing): step-36 refunds`

## STEP 37 — P6.4 Expenses  (effort: medium)
**SCOPE:** `src/billing/expenses/**`, entities (`voidedAt`, `voidReason`, `receiptNo`), NEW migration, matrix, tests.
**Endpoints (`@Perm('cash.write')` to write, `@Perm('cash')` to read):** `POST /expenses {title ≤120, amount}` (Idempotency-Key required, receipt `receipt:expense`), `GET /expenses?date=|dateFrom,dateTo&cursor`, `POST /expenses/:id/void {reason}`. No edit, no hard delete. A voided expense is excluded from every total. Voiding an expense already included in a cash close -> 409 `closed_movement`.
**Tests:** CRUD and caps; void excluded from daily summary (step 18 numbers change accordingly); closed-movement protection (use a direct DB `closeId` update to simulate until step 38); idempotency; roles (reception writes; admin reads; others 403).
**Commit:** `feat(cash): step-37 expenses`

## STEP 38 — P6.5 Cash close  (effort: max) ⚠ human reviews every line
**SCOPE:** `src/billing/cash-close/**`, entities (`cash_closes` additions: `receiptNo`, `openedFrom`, `userId` already), NEW migration (add `UNIQUE` on movement `closeId` semantics not needed), matrix, tests.
**Endpoint:** `POST /cash/close` (`@Perm('cash.write')`), `Idempotency-Key` REQUIRED. In ONE transaction: take `pg_advisory_xact_lock(hashtext('cash:'||userId))`; select the CALLER's open movements (`closeId IS NULL`): payments and refunds with `userId = caller`, non-voided expenses with `userId = caller` (no date cap, so a forgotten earlier day is swept in and labeled); if none -> 409 `nothing_to_close`. Compute totals via `money.ts`: `{received, refunded, expenses, net, byMethod, counts, from, to}`; insert `cash_closes` (`day` = clinic today, `receiptNo` from `receipt:close`); set `closeId` on EVERY selected row (single `UPDATE ... WHERE id = ANY(:ids)`), asserting the updated row count equals the selected count else throw and roll back.
**Immutability:** services that mutate payments/refunds/expenses must reject rows with a `closeId` (409 `closed_movement`). Add a DB trigger as defense in depth: forbid `UPDATE`/`DELETE` of `payments`, `refunds` rows where `closeId IS NOT NULL` except setting `closeId` from NULL (write it in the migration; document it because `migration:check` does not track triggers).
**Tests:** totals equal hand-computed values (build a fixture of ≥ 6 movements incl. a refund and a voided expense); movement created after close stays open and appears in the next close; **two parallel close calls -> exactly one `cash_closes` row and every movement counted once**; second call with no new movements 409; each cashier closes only their own movements (two reception users); attempts to mutate a closed movement via API and via direct SQL both fail; roles (admin GET only).
**Commit:** `feat(cash): step-38 cash close`

## STEP 39 — P6.6 Admin read-only cash + route completeness gate  (effort: high)
**SCOPE:** `src/billing/cash-close/**` (read endpoints), `scripts/list-routes.mjs` (new), `test/integration/matrix.completeness.mjs` (new), matrix.
**Endpoints:** `GET /cash/closes?dateFrom&dateTo&userId&cursor` and `GET /cash/closes/:id` (`@Perm('cash')`: admin, reception — reception sees only their own closes, admin sees all), `GET /cash/closes/:id/report` print data. Admin can NOT write anything under `/cash`, `/expenses`, `/invoices/:id/payments|refunds`.
**Completeness gate:** a script boots the compiled app module with the real router (use the Express router stack after `app.init()`, no listening port) and dumps every `METHOD path` to JSON. The test fails if ANY registered route is missing from `permissions.matrix.mjs` (allow an explicit `@Public` allowlist: login, refresh, health, ready, public booking, public settings, public doctors). Fix all gaps it finds across steps 1–38 by adding matrix rows (not by weakening the check).
**Tests:** reception cannot read another cashier's close (404); admin reads all; admin POST to every write route -> 403; completeness gate passes and demonstrably fails when a row is removed (prove once locally, then restore).
**Commit:** `test(security): step-39 route completeness gate; feat(cash): admin read-only`

## STEP 40 — P6.7 Nightly integrity audit  (effort: high)
**SCOPE:** `src/integrity/**` (new), entity `integrity_reports(id, runAt, ok bool, findings jsonb)`, NEW migration, `src/admin/**`, tests.
**Checks (set-based SQL, not row loops):**
1. Per invoice: `sum − discount − (paid − refunded) = net` (±0.001), `sum = Σ lines`, `paid = Σ payments`, `refunded = Σ non-void refunds`.
2. `net >= 0`; `situation 'مغلقة'` implies `net = 0`.
3. Stock: `medicines.stock = Σ batches.qty`; no negative batch; supplies likewise (step 41+ tables, check if exist).
4. Receipts: for each counter key, `count(rows) = max(receiptNo) = counters.value` (gapless proof).
5. Every payment/refund/expense with `closeId` points to an existing close; totals of each close recompute equal to its stored totals.
Run daily 02:00 clinic TZ (advisory lock, `DISABLE_SCHEDULER` honored). Store a report; on any finding create a notification for admin (deduped per run date) and an `audit_log` row. `POST /admin/jobs/integrity` (manual), `GET /admin/integrity/latest` (`@Perm('users')`).
**Tests:** clean DB -> `ok:true`; for EACH check, corrupt one row with direct SQL and assert the exact finding appears (invoice net, negative stock, receipt gap, bad close total); findings are capped at 200 rows per check with a `truncated` flag.
**Commit:** `feat(integrity): step-40 nightly financial and stock audit`

## STEP 41 — P7.1 Suppliers and supplies  (effort: medium)
**SCOPE:** `src/purchasing/**` (new), entities (`supply_movements`, `identityKey` on supplies and suppliers), NEW migration, matrix, tests.
**Endpoints:** `GET/POST/PATCH /suppliers`, `GET/POST/PATCH /supplies` (read `@Perm('supplies')`: admin, reception, pharmacist, purchasing; write `@Perm('supplies.write')`: admin, pharmacist, purchasing — confirm against `PERMS`). Supplies fields `name, minStock, cost`; **`stock` is read-only** (changed only by movements). `lowStock` flag computed in SQL. Unique active identity via a stored normalized `identityKey` + partial unique index on the entity decorator. No hard delete (`active`). Keyset pagination envelope.
**Tests:** CRUD; duplicate identity 409; `stock` write rejected; low-stock filter; reception read-only (403 on writes); lab/doctor 403; concurrent duplicate create -> one 201.
**Commit:** `feat(purchasing): step-41 suppliers and supplies`

## STEP 42 — P7.2 Purchase orders  (effort: max)
**SCOPE:** `src/purchasing/purchases/**`, entities (`purchases` additions: `receivedAt`, `receivedBy`, `version`), NEW migration, matrix, tests.
**Endpoints (`@Perm('supplies.write')`):** `POST /purchases {supplierId, date, invoiceNo?, lines:[{supplyId, qty, cost}], note?}` (1–100 lines, no duplicate supply, totals computed server-side with `money.ts`, status `draft`), `PATCH /purchases/:id` (draft only, OCC), `POST /purchases/:id/cancel` (draft only), `POST /purchases/:id/receive` (`Idempotency-Key` REQUIRED). `GET /purchases` keyset + filters `status,supplierId,dateFrom,dateTo` (`@Perm('supplies')`).
**Receive transaction:** lock the purchase `FOR UPDATE`; status must be `draft` else 409 `already_received`/`purchase_cancelled`; lock the involved supplies **in ascending id order**; for each line insert `supply_movements(kind='receive', qty, refId=purchaseId)` and `supply.stock += qty`; set supply `cost` to the line cost ONLY if the frontend does so (cite; else leave); status `received`, `receivedAt/By`; audit.
**Tests:** lifecycle; totals rounding; draft edits vs received immutability; receive twice sequentially -> 409, in parallel (5×) -> stock increased exactly once and one set of movements; two purchases touching the same supplies in opposite line orders received in parallel -> no deadlock (run 20 times); idempotent replay; role matrix.
**Commit:** `feat(purchasing): step-42 purchase orders`

## STEP 43 — P7.3 Supplier payments  (effort: high)
**SCOPE:** `src/purchasing/payments/**`, entity `purchase_payments(id, purchaseId, amount, method, userId, receiptNo, createdAt)`, NEW migration, matrix, tests.
**Rules:** `POST /purchases/:id/payments` (`@Perm('supplies.write')`, Idempotency-Key required): purchase must be `received` (409 `purchase_not_received`); lock the purchase; `amount <= total − paid` else 409 `overpay`; `purchases.paid` updated; receipt from `receipt:purchase_payment`; `GET /purchases/:id/payments`. These payments are a SEPARATE ledger: they do **not** enter the cashier's cash close (unless the human decided otherwise — if so STOP and ask). Include `remaining` in purchase responses.
**Tests:** partial/full payments; overpay cap incl. race (two parallel payments each valid alone but not together -> exactly one succeeds); draft purchase rejected; idempotent replay; gapless numbering; integrity check (step 40) extended to cover `paid = Σ purchase_payments`.
**Commit:** `feat(purchasing): step-43 supplier payments`

## STEP 44 — P7.4 Supply consumption  (effort: high)
**SCOPE:** `src/purchasing/supplies/**`, migration (`CHECK (stock >= 0)` on supplies, if not present), notifications, matrix, tests.
**Endpoints:** `POST /supplies/:id/consume {qty int 1–100000, reason ≤200}` (`@Perm('supplies.write')`, Idempotency-Key required): lock supply `FOR UPDATE`; insufficient -> 409 `insufficient_stock` (no partial change); movement `consume`; notification to the purchasing role ONLY when stock crosses from above to at/below `minStock` (dedupe). `GET /supplies/:id/movements` keyset (`@Perm('supplies')`).
**Tests:** happy; insufficient; **20 parallel consumes of 1 unit against stock 10 -> exactly 10 succeed, stock = 0, never negative**; single low-stock notification at the crossing; movements sum matches stock history; roles.
**Commit:** `feat(purchasing): step-44 supply consumption`

## STEP 45 — P7.5 Purchase order print + purchasing isolation  (effort: medium)
**SCOPE:** `src/purchasing/purchases/**`, matrix, tests.
**Endpoint:** `GET /purchases/:id/print` (`@Perm('supplies')`): `{clinic brand, supplier, number, date, invoiceNo, status, lines, total, paid, remaining, createdBy}`.
**Isolation gate (critical):** add a test that logs in as the `purchasing` role and calls EVERY patient-data route in the matrix (patients, appointments, visits, rx, lab, invoices, queue, reports, notifications, timeline, documents, photos where they exist) expecting 403/404, and asserts no response body from any allowed route contains a patient name from a seeded fixture (deep string search).
**Tests:** print totals match stored; draft/cancelled printable with status marker; isolation gate; matrix.
**Commit:** `feat(purchasing): step-45 PO print and purchasing isolation test`

---

## Final report after step 45
`.opencode/plans/steps-34-45.final.md` (≤ 60 lines): per step commit hash, tests added, deviations, ALL open questions (Q1, Q3, supplier-payments-in-cash-close, close semantics). Run the integrity job once on the final test DB and paste its output. Update `BACKEND_MASTER_PLAN.md` §9/§14 (P6, P7) only for items whose gates truly passed. STOP.
