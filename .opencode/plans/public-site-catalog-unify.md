# Public site ↔ real clinic catalog

## Problem
- `ClinicWeb/clinics.html` + `doctors.html` use `initCrud` → `DB.get()` (localStorage),
  seeded by `public/ClinicWeb/js/core/seed.js` (3 clinics, 3 doctors).
- `GET /api/public/doctors` reads PostgreSQL; `run-seed.ts` only creates `Dr. Seed`,
  no clinics/specialties → empty departments + mismatched doctor.
- Two data stores; the public API must read the real backend catalog.

## Scope
- `nabd-backend`: entities, new migration, booking service/module, seed, tests
- `frontend/src/site`: consume real clinics/specialties/doctors (no hardcoded arrays)

## Plan
1. Add `active` to `clinics`/`doctors` entities + a new migration.
2. `listDoctors()` reads active clinics/specialties/doctors and returns
   `clinics`, `specialties`, `services`, and doctors with clinic/specialty names.
3. `book()` resolves doctor by name, then clinic by name, then specialty; only active doctors.
4. Seed the real demo catalog idempotently; replace `Dr. Seed` with `د. أحمد محمود`.
5. Site: use real specialties (fall back to clinics) — no hardcoded data.
6. Add integration test: public payload + clinic booking + reception visibility.
7. Gates: typecheck, build, test, frontend build; commit locally.
