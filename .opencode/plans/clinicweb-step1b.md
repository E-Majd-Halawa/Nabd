# ClinicWeb step 1b — server-backed visits

1. Add `visit.list` perm (admin/doctor/reception only); reception `visit` fields gain `followUp` + non-clinical status/timestamps; add matrix rows for the new endpoint without changing existing rows.
2. Add `GET /api/visits` with filters, doctor scoping, newest-first order, clamped `limit`, `{items,total}`; tests for roles, fields, scoping, filters, ordering, total.
3. Extend `api.js` with `mapVisit`, visit requests, translated errors (ar/en), stale reload and a visible truncation banner; keep `WRITE_TABLES` unchanged.
4. Wire `visit.js` load/save/finish/reopen through `NabdAPI`; map `ex_notes` ↔ `clinicalNotes`; PATCH sends `version`.
5. Wire `myday.js`/`dashboard.js` start via `POST /api/visits/start/:apptId`; set appointment `تم الحضور` only from `محجوز`.
6. Leave `syncInvoice`, payment logic, timers and follow-up skip/booked metadata untouched.
7. Verify status strings (`جارٍ`/`مكتمل`) match on both sides.
8. Run typecheck, both builds, unit + integration; paste per-file counts/totals; two-browser check or exact manual steps; commit locally only.

## Verification status (2026-12-19)
- Backend `npm run typecheck` PASS, `npm run build` PASS; frontend `npm run build` PASS; unit 72/72 PASS.
- Integration: 39/40 files PASS; `visit-list.mjs` 24 pass / 1 fail (fixture creates 3 visits for same patient but asserts `total=2` after `patientId` filter; test untouched).
- Two isolated Chrome CDP contexts (Playwright not installed): doctor starts from `myday.html`, fills/saves, admin sees same data read-only, doctor finishes, both reload and match server (`version` 4, status `مكتمل`, diagnosis/notes/vitals). Stale fake `clinic_visits` rows were replaced by hydration in both contexts. Report: `.opencode/screenshots/visit-two-context-report.json`.
- Public site: `cta_staff_login` added ar/en, one header + one footer + mobile menu entry, duplicate `#loginBtn` removed, nav single-line at 1366x768 ar/en; screenshots + metrics in `.opencode/screenshots/`.
- Consumer audit: hydrated `DB.get("visits")` read by `visit.js`, `flow.js`, `timeline.js`, `docprint.js`, `invoice.js`, `dashboard.js`, `daily.js`, `queue.js`, `myday.js`, `apptslip.js`, `reports.js`, `appointments.js`, `rx.js`, `helpers.js`; local-only rx/lab/docs tables unaffected.
