# Nabd backend

NestJS 10 + PostgreSQL 16 + TypeORM 0.3.

## Local workflow

1. Start Postgres (docker): `docker compose -f docker-compose.test.yml up -d`
2. Install deps: `npm install`
3. Build: `npm run build`
4. Run migrations: `npm run migration:run` (DATABASE_URL set)
5. Seed: `npm run seed` (accounts only by default; demo clinics/doctors/services and the demo
   billing setting require `SEED_DEMO_CATALOG=true` in non-production environments)
6. Start: `npm run start` (or `npm run start:dev`)

## Testing

- `npm run test:unit` — build, compile `src/**/*.spec.ts`, run the compiled unit tests.
- `npm test` — unit tests, then the integration runner.
- The runner creates a throwaway `nabd_test_<random>` database, applies migrations, seeds,
  starts the compiled app on a free port, runs `test/smoke.mjs` (when present) and every
  `test/integration/*.mjs` file sequentially, then always kills the app and drops the database
  (including on failure and SIGINT/SIGTERM).
- Postgres is required: `docker compose -f docker-compose.test.yml up -d`.
- `TEST_DB_ADMIN_URL` defaults to `postgres://nabd:nabd@localhost:55432/postgres`.
- Throttle limits are env-configurable with unchanged defaults:
  `THROTTLE_GLOBAL_LIMIT=200`, `THROTTLE_LOGIN_LIMIT=8`, `THROTTLE_PUBLIC_BOOK_LIMIT=6`,
  `THROTTLE_REFRESH_LIMIT=20`.

## Scripts

- `npm run typecheck` — tsc noEmit
- `npm run build` — nest build
- `npm test` — unit + integration tests
- `npm run test:unit` — compiled unit tests only
- `npm run test:integration` — throwaway-DB integration runner
- `npm run migration:generate` — generate migration
- `npm run migration:run` — apply migrations
- `npm run migration:revert` — revert last migration
- `npm run migration:show` — list migrations
- `npm run migration:check` — verify no pending schema changes