# Public site ↔ nabd-backend wiring

## Scope
- `frontend/src/site/**` (React markup + legacy behaviour)
- `nabd-backend/src/booking/**` (public doctors/book contract)
- new integration test for the public contract

## Findings
1. `GET /api/public/doctors` returned a raw `Doctor[]`; the site expects
   `{ ok, site, services, specialties, doctors }`, so it rendered the
   "departments/doctors unavailable" fallbacks.
2. `POST /api/public/book` only accepted `{ name, phone, doctorId, date, time }`,
   but the site posts `{ name, mobile, deptAr, doctorAr, date, period, note }`.
   Every public submission therefore failed validation.
3. Services/hours were never fetched from the backend for the public site.
4. JSX console errors: `preserveaspectratio`, `referrerpolicy`, uncontrolled `checked`.
5. `script.js` still called a non-existent `/api/chat` (404 on every chat message).

## Plan
- Return real specialties/doctors/services + brand hours from `listDoctors()`.
- Keep the canonical booking path (tests depend on it); add a legacy/request
  path that resolves doctor/department, finds the first free 30-min slot in the
  requested morning/evening period (14 days, Fridays skipped), then persists the
  patient + online appointment in one transaction; unique slot conflicts retry.
- Never hardcode doctors/departments; all data comes from repositories.
- Fix JSX attribute casing and `defaultChecked`; make chat use the built-in
  local reply unless `window.NABD_CHAT_API` is configured.
- Add `test/integration/public-site.mjs`; keep `test/smoke.mjs` untouched.
