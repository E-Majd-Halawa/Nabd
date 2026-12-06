# PG as single source of truth

## Scope
- Part 1: apply dev migration + seed (`nabd-backend`), verify `/api/public/doctors`.
- Part 2: fail-fast on pending migrations at boot (`src/main.ts`, maybe `data-source.ts`).
- Part 3: wire `ClinicWeb` `clinics.html`, `doctors.html`, `appointments.html`,
  `online.html` to `/api/...` in server mode; stop `seed.js` shadowing.
- Part 4: gates + live E2E + local commit.

## Plan
1. `npm run build`, `migration:run`, `seed` on `localhost:5432/nabd`; assert
   `clinics.active`/`doctors.active`, seeded rows, `GET /api/public/doctors` 200.
2. Add `assertNoPendingMigrations()` in bootstrap using `DataSource.showMigrations()`;
   skip when `MIGRATIONS_STRICT=false`/test runner. Log clear Arabic+English error.
3. Add `js/core/api.js`: server-mode detection (`/api/health`), JWT login via
   `/api/auth/login`, token storage, `apiFetch`. Map backend rows ↔ legacy shape.
4. `initCrud` (clinics/doctors) + appointments/online: in server mode load via API,
   write via API, re-render; keep localStorage path only when backend absent.
5. `seed.js`: never write catalog tables when server mode is detected.
6. Run typecheck/build/lint/format:check, `npm test`, frontend build; live E2E;
   confirm `test/smoke.mjs` unchanged; commit locally; update plan §9/§14.

## Part 3 status (done)
- Added `ClinicWeb/js/core/api.js` (sync `/api/health` probe, JWT session,
  hydrate clinics/specialties/doctors/patients/appointments, write-through
  POST/PUT/PATCH/DELETE). `seed.js` is skipped in server mode.
- Wired `clinics.html`, `doctors.html`, `appointments.html`, `online.html`,
  `login.html`; appointments/online poll every 20s for public bookings.
- Reception's patient projection omits `regStatus`, so `api.js` derives it from
  the server filter `GET /appointments?source=online&regStatus=incomplete`
  (no fabricated status). `mobile` falls back to `phone` for online bookings.
- Local-only gates disabled in server mode: `sweepNoShows` (NoShowService owns
  it) and the invoice fee gate in `checkInBlock` (billing not migrated yet);
  patient-completeness check stays. Appointment delete hidden (API has no
  delete); save uses the server-assigned id.
- Doctor form hides `nameEn/photo/bio/bioEn` (no PostgreSQL columns).
- Verified live via the Vite proxy: clinic/doctor create→edit→deactivate
  appears/disappears in `/api/public/doctors`; public booking (`source=online`)
  appears in the list; cancel persists; reception can read catalog + cancel.
  Test rows removed; DB back to seed baseline. `node --check` passes.
- Not in scope/known gaps: `book.html` (legacy local form) still uses
  localStorage; patients.html completion and billing pages are not wired yet;
  admin legacy PERMS hides status buttons (backend permits).

