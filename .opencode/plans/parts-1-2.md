# Plan: Parts 1 & 2 (Backend Migration, Seed, Startup Guard, Verification)

1. **Build & Migrate**: Run `npm run build` and `npm run migration:run` in `nabd-backend` to ensure schema is fully up-to-date with `AddCatalogActive1796130000000`.
2. **Seed**: Run `npm run seed` to populate real catalog (clinics, specialties, doctors, services) and adopt `Dr. Seed`.
3. **Verify Endpoint**: Start backend or test `GET /api/public/doctors` returning HTTP 200 with real departments and doctors.
4. **Startup Migration Guard & Tests**: Verify `main.ts` startup check for pending migrations and ensure `npm test` passes.
