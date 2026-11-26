# Steps 11–20 final summary (P3.3–P3.10, P4.1, P4.2)

| step | commit | tests added (file) | deviations / notes |
|---|---|---|---|
| 11 | 5f739d6 | `patients.duplicates.mjs` (+ norm/normPhone unit) | Force-create flag added to the public booking path only for roles with `patients.write`; `mobileNorm`/`nameNorm` stay internal (never returned). |
| 12 | bc99bd5 | `no-show.mjs` | Appointments in `حضر` with no visit are NOT auto-no-showed (spec silence) → open question below. `@nestjs/schedule` added (spec-approved package). |
| 13 | 327a610 | `online-bookings.mjs`, `public-booking-race.mjs` | Public booking keeps its old contract; `regStatus` filter ignored for the doctor role (no global view). |
| 14 | c0a624b | `waitlist.mjs` | Waitlist match notifies reception only; the first matching entry is notified per freed slot. |
| 15 | 517dc58 | `queue.mjs` | Ticket numbering is per clinic day (spec) while the frontend numbers per doctor booking order → open question below. |
| 16 | 06f5bc6 | `doctor-status.mjs`, `billing-settings.mjs` | `settings.visitServiceId` links the exam service by id (not name); transitions are a table in code (Q2 still open). |
| 17 | 9e40d00 | `print-slip-card.mjs` | No `audit_log` table exists → audit printed through `Logger` only. `patients.address` added via a NEW migration. |
| 18 | e833374 | `daily-summary.mjs` | No expression index on the TZ conversion (`AT TIME ZONE` is STABLE, not IMMUTABLE); aggregation stays on a seq scan by design. |
| 19 | de3ab81 | `medicines.mjs` | `stock` on medicine create/update is rejected with `400 validation_failed` (no DTO whitelist); price changes are logged via `Logger` (no audit table). |
| 20 | dbcbc57 | `batches.mjs` + `scripts/check-stock-invariant.mjs` | Admin is NOT read-only: `src/common/permissions.ts` gives admin every permission, so the spec sentence "admin read-only" conflicts with the permission source of truth (documented, `permissions.ts` wins). Batch merge uses a DB unique index (`uq_med_batch_lot`) + `ON CONFLICT` upsert instead of check-then-insert. |

## Gates (per step)
`npm run typecheck`, `npm run build`, `npm run lint`, `npm run format:check`, `npm test`,
`npm run migration:check` (no drift), `git diff --stat -- test/smoke.mjs` (empty), `@reviewer` → `VERDICT: PASS`.
Every schema change shipped as a NEW migration; earlier migrations were never edited.

## Stock invariant (step 20)
- Recompute SQL: `SELECT COALESCE(SUM(qty),0) FROM med_batches WHERE medicine_id = $1` → `medicines.stock`.
- `scripts/check-stock-invariant.mjs` output on the test DB: `stock invariant OK (10 medicines checked)` (exit 0).

## Open questions for the human
1. Q2 (step 16): which doctor status transitions are allowed? Current implementation follows the frontend transition table; please confirm.
2. Step 12: what should happen to appointments in `حضر` (arrived) that never started a visit? They are left untouched by the no-show job.
3. Step 15: ticket numbers — per clinic day (backend, as specified) vs per doctor booking order (frontend). Please pick one.
4. Step 17/19/20: there is no `audit_log` table; audit events are written with `Logger`. Should an audit table be added (P9)?
5. Step 20: admin read-only conflict — the step text says admin is read-only but `permissions.ts` grants admin everything. Confirm the intended behavior.
6. Step 18: daily-summary aggregation has no supporting expression index; acceptable at current scale?
