# Step 1 plan - P2.1 Migrations

## Scope
src/data-source.ts, src/migrations/, package.json scripts, .env.example, src/app.module.ts, src/seed/run-seed.ts, README.md.

## Plan
1. Scaffold minimal NestJS 10 + TypeORM 0.3 + pg project (backend absent in repo).
2. Implement getDataSourceOptions() single source; synchronize only DB_SYNC==='true' && NODE_ENV!=='production'.
3. Add scripts migration:generate/run/revert/show/check using typeorm CLI against dist/data-source.js.
4. Create core+clinical entities with 3 partial unique indexes (uq_slot, uq_visit_appt, uq_invoice_visit).
5. Generate Init migration; verify indexes have WHERE clauses.
6. Test run/revert round-trip and migration:check (no pending).
7. Seed admin user; document workflow in README.

## Risks
- Backend P1 baseline (30+ tables, business modules, smoke.mjs) is missing from repo; scaffold is minimal foundation only.
- Steps 2-10 cannot execute without real backend source.