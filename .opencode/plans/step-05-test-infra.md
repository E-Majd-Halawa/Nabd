# Step 5 — P2.5 Test infrastructure

## Scope
- `package.json` scripts, `tsconfig.build.json`/`tsconfig.spec.json`, `scripts/test-integration.mjs`,
  `test/helpers.mjs`, `test/integration/{throttle,public-booking-race}.mjs`,
  `src/**/*.spec.ts`, `src/common/{throttle.config,norm}.ts`, throttle sites, `README.md`.

## Steps
1. `throttle.config.ts` with safe positive-int parsing; wire global/login/booking/refresh limits.
2. `norm.ts` (`norm`, `normPhone`) ported from the frontend reference (no business-logic wiring).
3. Unit specs: permissions/can/filterFields (all roles x patient/visit), SlotsService fake repo
   (Friday, past, future grid, booked, custom hours via subclass), norm/normPhone, dates.
4. `test:unit` = prod build (tsconfig.build excludes specs) + `tsc -p tsconfig.spec.json` +
   `node --test "dist/**/*.spec.js"`. `npm test` = unit then integration.
5. Runner: create `nabd_test_<random>`, run compiled migrations, seed, free port, health wait,
   sequential test files, drop DB + kill children in `finally` and SIGINT/SIGTERM.
6. Main app gets high throttle limits; `throttle.mjs` gets a second app with limits=3.
7. Race test: 8 distinct people, same doctor/date, 8 distinct times; >=5 x 201; DB uniqueness
   via authenticated `GET /appointments`.
8. README testing section.

## Evidence
- `npm run typecheck` 0 errors; `npm run build` success.
- `npm run test:unit`: 37/37 (permissions, SlotsService, norm, dates).
- `npm test`: 34/34 auth + 36/36 race (201 count 8/8) + 10/10 throttle + 15/15 visits; throwaway DB dropped; 0 leftover.
- Failure path (missing migrations) drops DB and exits 1.
- Reviewer round 1 (big-pickle): **VERDICT: PASS**; MINORs recorded: waitForReady accepts 404
  (no health route until Step 7), test-file children not tracked in cleanup(), stale-DB
  cleanup has a concurrent-runner race window, shell-string ADMIN_URL interpolation NIT,
  password-with-`@` log redaction NIT. No BLOCKER/MAJOR.

## Notes
- `test/smoke.mjs` is absent from this scaffold; the runner skips it with a warning and must not
  create/modify it. P1 baseline gap recorded as risk.
- SlotsService has no settings/lead-time implementation yet; tests cover current behavior
  (today-as-bookable, no past slots) and custom hours via a test subclass.
