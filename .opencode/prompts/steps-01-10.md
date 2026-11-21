# STEPS 01–10 SPEC (P2.1–P2.8, P3.1, P3.2) — Nabd backend

Place this file at `.opencode/prompts/steps-01-10.md`. It is the single source of truth for these 10 steps.
Read `AGENTS.md` first. This file adds step-specific detail; if they conflict, AGENTS.md invariants win.

## 0. How to run this spec

**Execute exactly ONE step per turn, in order 1 → 10. After each step STOP and wait for the human to say `NEXT`.**
Never start a step whose predecessor is not marked DONE in the state file.

State file: `.opencode/plans/steps-01-10.state.md`. Create it on first run with this table and keep it current:
`| step | title | status (TODO/IN-PROGRESS/DONE/BLOCKED) | commit hash | notes |`
Update it only as the last action of a step, after the gate passes.

### Gate (must pass, with real output shown, before a step may be marked DONE)
1. `npm run typecheck` — zero errors.
2. `npm run build` — success.
3. The test commands available at that step (see each step) — all green.
4. `git diff --stat -- test/smoke.mjs` — EMPTY. The 21 tests in `test/smoke.mjs` are the regression contract and are never edited.
5. Run `@reviewer` with the step's SCOPE and ACCEPTANCE; require `VERDICT: PASS`. If FAIL: fix and re-run (max 2 rounds), then STOP and report.
6. One commit per step: `<type>(<scope>): step-NN <title>`. Never push.
7. Report: `DONE | step | files changed | commands + results | tests added | risks/open questions`.

### Facts about the current code (verified; do not rediscover, but do verify before editing)
- Stack: NestJS 10, TypeORM 0.3, PostgreSQL 16, Socket.io, JWT (`@nestjs/jwt`), `bcryptjs`, `class-validator` (global ValidationPipe: whitelist + forbidNonWhitelisted + transform).
- Entities: `src/entities/{core,clinical,ops}.entities.ts`; `ALL_ENTITIES` exported from `src/entities/index.ts`.
- Currently `synchronize` is controlled by `DB_SYNC=true` in `app.module.ts` and in `src/seed/run-seed.ts` (own DataSource).
- Partial unique indexes that MUST survive any schema change: `uq_slot` (appointments: doctorId,date,time WHERE active = true), `uq_visit_appt` (visits: apptId WHERE apptId IS NOT NULL), `uq_invoice_visit` (invoices: visitId WHERE visitId IS NOT NULL).
- Auth: `POST /api/auth/login` returns `{ token, user }` (field name `token` is relied on by tests). JWT payload `{sub, role, did, tv}`; `JwtAuthGuard` re-reads the user and compares `tokenVersion`.
- Errors are thrown as `BadRequestException('bad_refs')`, `ConflictException({code:'slot_taken', message})`, `ConflictException({code:'stale', message, current})`, etc. Tests assert on HTTP status and on `body.code` (`slot_taken`, `stale`).
- Public booking `POST /api/public/book` has a legacy contract that the public website depends on: success `{ok:true, ref, doctor, date, time}`; failures `{ok:false, error:'name'|'phone'|'limit'|'nodoctor'|'noslot'}` with statuses 422/422/409/409/409. Keep this contract.
- `GET /api/appointments` returns a plain JSON ARRAY (max 1000). Tests rely on that.
- Throttling: global 200/min; login 8/min; `/public/book` 6 per 10 min per IP.
- `test/smoke.mjs` expects a CLEAN seeded database (`SEED_DEMO=1`, admin password `ChangeMe!123`, demo password `Demo#12345`) and a running server at `BASE`.
- Known defect to fix in step 5: smoke.mjs makes exactly 6 calls to `/public/book` before its "concurrent public booking" test, which exhausts the 6-per-10-min limit, so that concurrency test receives only 429s and passes vacuously.

### Conventions introduced by these steps
- New integration tests go in `test/integration/*.mjs`, each self-contained, using `test/helpers.mjs` (created in step 5). They must use calendar days at least 12 days ahead (non-Friday, within 30 days) and unique names/phones so they never collide with smoke.mjs data or with each other.
- New unit tests are `src/**/*.spec.ts` using `node:test` + `node:assert/strict` (no new test framework).
- Dependencies: you may add ONLY the packages named in a step. Anything else -> STOP and ask.
- Schema changes: only through migrations from step 1 onward. Never `synchronize`.

---

## STEP 1 — P2.1 Migrations  (effort: high)
**Goal:** replace `synchronize` with TypeORM migrations; zero schema change.
**SCOPE:** `src/data-source.ts` (new), `src/migrations/` (new), `package.json` scripts, `.env.example`, `src/app.module.ts` (TypeORM options only), `src/seed/run-seed.ts` (DataSource construction only), `README.md` (commands only).
**Requirements**
1. `src/data-source.ts` exports a `DataSource` (postgres, `DATABASE_URL`, `entities: ALL_ENTITIES`, `migrations: [<dist glob for compiled migrations>]`, `synchronize: false`) and loads `dotenv/config`. `app.module.ts` and `run-seed.ts` must reuse the same options factory so there is one source of truth. `migrationsRun` stays false (migrations are run explicitly).
2. Add scripts `migration:generate`, `migration:run`, `migration:revert`, `migration:show`, `migration:check`. Determine the exact TypeORM 0.3.x CLI invocation by reading `node ./node_modules/typeorm/cli.js --help` and each subcommand's help. Do NOT guess flags. The CLI runs against the compiled `dist/data-source.js` (no ts-node is installed; do not add it).
3. Generate ONE initial migration named `Init` against an EMPTY database. Inspect the generated SQL and confirm the three partial unique indexes exist WITH their WHERE clauses. If any is missing or lacks its WHERE, fix the entity decorator and regenerate.
4. `DB_SYNC` default becomes `false` in `.env.example`; `synchronize` only when `DB_SYNC==='true'` and `NODE_ENV!=='production'` (refuse to start with synchronize in production).
5. Document the exact local workflow in README (create DB -> migration:run -> seed -> start).
**Safety:** use throwaway databases named `nabd_mig_*`; never touch the main dev DB.
**Acceptance (show outputs):** (a) fresh empty DB -> `migration:run` succeeds; (b) `npm run seed` works with DB_SYNC=false; (c) `migration:check` (or generate in dry mode) on that DB reports NO pending changes; (d) `psql \d` (or a query on pg_indexes) shows the 3 partial indexes with predicates; (e) `migration:revert` then `migration:run` round-trips; (f) the server starts and the existing smoke suite passes against that DB.
**Commit:** `build(db): step-01 typeorm migrations`

## STEP 2 — P2.2 Unified error format  (effort: high)
**Goal:** one error envelope for the whole API, without breaking existing tests or the public-booking contract.
**SCOPE:** `src/common/errors.ts` (new: code catalog + Arabic messages), `src/common/http-exception.filter.ts` (new), `src/main.ts` or `app.module.ts` (register filter), controllers (only to replace bare string exceptions with catalog codes), `src/common/*.spec.ts` (unit tests).
**Envelope:** `{ statusCode, code, message, details?, requestId? }` — `code` is a stable machine string, `message` is Arabic and user-displayable.
**Requirements**
1. Global `@Catch()` filter. Mapping rules:
   - `HttpException` whose response object has `code` -> keep that code, keep status.
   - `HttpException` with a plain string message matching `/^[a-z][a-z0-9_]*$/` (e.g. `'bad_refs'`) -> that string is the `code`.
   - ValidationPipe failures -> status 400, `code:'validation_failed'`, `details:[{field, constraints}]` (build a flat, stable list; never leak class names).
   - Payload-too-large / malformed JSON -> `payload_too_large` / `malformed_json`.
   - Throttler -> 429, `code:'rate_limited'`.
   - Anything else -> 500, `code:'internal_error'`, generic Arabic message. NEVER include stack traces or raw DB errors in the body. Log the real error server-side with the requestId.
2. `stale` conflicts: keep `code:'stale'`; move the `current` record into `details.current`, AND ALSO keep top-level `current` for now to stay backward compatible (mark the duplicate with a TODO to remove in step P11.1).
3. **Public booking contract exception:** for responses that already contain `ok:false`, keep `ok:false` and `error` exactly as they are and merely ADD `statusCode` and `code` (= the `error` value). Success bodies are not touched.
4. `errors.ts` exports a typed catalog `{ [code]: { status, message_ar } }`; the filter fills `message` from it when the exception did not provide one. Include every code currently used in the codebase (grep `Exception(` to build the list; do not invent codes that no code path raises).
5. Replace bare-string exceptions in controllers with catalog-backed ones ONLY where it does not change status or `code`.
**Tests (unit, `src/common/http-exception.filter.spec.ts`):** each mapping rule above, including the public-booking shape, validation details shape, and that a thrown `Error('secret db detail')` yields 500 `internal_error` with no leak. Because there is no test runner script before step 5, run the compiled spec directly with `node --test dist/common/http-exception.filter.spec.js` and show the output; step 5 wires it into `npm test`.
**Acceptance:** typecheck/build; the spec passes; full existing smoke suite passes unchanged against a fresh migrated DB (use the step-1 workflow).
**Commit:** `feat(errors): step-02 unified error envelope`

## STEP 3 — P2.3 Controller -> Service refactor, behavior preserving  (effort: high)
**Goal:** thin controllers; logic in services. **No public behavior change.**
**SCOPE:** `src/{appointments,visits,patients,booking,billing}/` only. Do not touch tests, entities, or other modules.
**Rules**
- Public HTTP behavior must be byte-for-byte identical: same routes, methods, statuses, error codes, response shapes, `@Perm` decorators.
- Do the modules ONE AT A TIME in this order, running the full gate and making one commit per module: appointments, visits, patients, booking, billing. After each module commit, continue to the next within this same step ONLY if the gate is green; otherwise revert that module (`git checkout -- <files>` for tracked files, delete the new service file) and STOP.
- Controllers keep: routing, DTOs, `@Perm`, `@CurrentUser`, parameter parsing. Services get: queries, transactions, business rules, realtime emission (injected `RealtimeGateway`), notifications.
- Realtime emission stays AFTER transaction commit (visits.start currently does this; preserve).
- Do not rename providers that other modules import (`SlotsService` is exported by `AppointmentsModule`).
- No `any` added.
**Acceptance:** for every module: typecheck, build, full smoke green on a fresh migrated DB; `git diff --stat -- test/` empty; reviewer PASS. Final summary table: module | controller LOC before -> after | service LOC.
**Commits:** `refactor(<module>): step-03 extract service` (five commits)

## STEP 4 — P2.4 Refresh tokens & logout  (effort: xhigh)
**Goal:** short-lived access tokens + rotating refresh tokens with reuse detection.
**SCOPE:** `src/auth/**`, `src/entities/core.entities.ts` (add `Session`), a NEW migration (never edit `Init`), `src/main.ts` (cookie parsing), `.env.example`, `package.json` (you MAY add `cookie-parser` and `@types/cookie-parser`), `test/integration/auth.refresh.mjs` (new, may use a local helper until step 5 creates the shared one).
**Design (follow exactly)**
- Access token: JWT, default lifetime `15m` (`JWT_EXPIRES`), payload unchanged. `POST /auth/login` still returns `{ token, user }` where `token` is the access token (tests depend on `token`).
- Refresh token: 256-bit random, base64url, opaque. Stored ONLY as SHA-256 hash in table `sessions(id, userId, familyId, tokenHash unique, userAgent, ip, createdAt, expiresAt, rotatedAt null, revokedAt null)`. Lifetime 14 days (`REFRESH_TTL_DAYS`).
- Delivery: `HttpOnly; SameSite=Strict; Path=/api/auth; Secure` (Secure only when `NODE_ENV==='production'`) cookie `nabd_rt`. Never in the response body.
- `POST /auth/refresh` (`@Public`, throttled 20/min): reads the cookie; valid & unrotated -> mark rotated, issue NEW refresh (same `familyId`) + new access token; **if the presented token was already rotated or revoked -> revoke the ENTIRE family and return 401 `refresh_reuse_detected`**. Expired/unknown -> 401 `refresh_invalid`. Inactive user or `tokenVersion` changed -> 401.
- `POST /auth/logout` (authenticated): revoke the current family, clear cookie. `POST /auth/logout-all`: revoke all of the user's sessions AND increment `users.tokenVersion` (invalidates all access tokens immediately).
- Password change/disable/role change in `users` already bump `tokenVersion`; also revoke sessions there.
- Add a cleanup method (not scheduled yet) that deletes sessions expired > 7 days ago.
**Pitfalls:** do not log tokens; compare hashes with `crypto.timingSafeEqual`; wrap rotation in a transaction with `FOR UPDATE` on the session row so two concurrent refreshes with the same token yield exactly one success and the family is then revoked by the loser's reuse detection.
**Tests (integration):** login sets cookie and not a body refresh field; refresh rotates (old token afterwards -> 401 + family revoked, new token also dead); logout kills refresh; logout-all makes an existing ACCESS token fail with 401; concurrent double-refresh -> exactly one 200; cookie flags present.
**Acceptance:** gate + smoke green (login contract intact); new tests green; reviewer PASS.
**Commit:** `feat(auth): step-04 refresh token rotation`

## STEP 5 — P2.5 Test infrastructure  (effort: high)
**Goal:** `npm test` works on a clean machine with one command, and the vacuous throttle-masked test is fixed.
**SCOPE:** `package.json` scripts, `tsconfig.build.json` (new, excludes `*.spec.ts` from production build), `scripts/test-integration.mjs` (new), `test/helpers.mjs` (new), `docker-compose.test.yml` (new), `src/**/*.spec.ts` (new unit tests), `src/common/throttle.config.ts` (new), the `@Throttle`/ThrottlerModule configuration sites, `README.md`.
**Requirements**
1. **Unit tests** with `node:test`: `permissions.can`/`filterFields` (every role × both entities, including that `passwordHash`-like fields and forbidden fields are removed), `SlotsService.grid` and `free` with fake repositories (Friday closed, past dates empty, lead time today, custom hours from settings), `norm`/`normPhone` (Arabic digits, hamza/ya/ta marbuta), `dates` helpers (`addDays`, `dayOfWeek`). Scripts: `test:unit` = build then `node --test` over compiled `*.spec.js`.
2. **Integration runner** `scripts/test-integration.mjs` (Node ESM, no shell dependencies): reads `TEST_DB_ADMIN_URL` (default `postgres://nabd:nabd@localhost:55432/postgres`), creates a fresh database `nabd_test_<random>`, runs the compiled migrations, seeds (`SEED_DEMO=1`, known admin password), starts the compiled app as a child process on a free port with `NODE_ENV=test`, waits for `/api/health`, runs `test/smoke.mjs` and every `test/integration/*.mjs` sequentially with `BASE` set, then ALWAYS kills the child and drops the database (also on failure/SIGINT). Exit code reflects success. `docker-compose.test.yml`: postgres:16 on host port 55432 with tmpfs storage.
3. **Throttle fix:** make limits env-configurable with unchanged defaults: `THROTTLE_GLOBAL_LIMIT` (200), `THROTTLE_LOGIN_LIMIT` (8), `THROTTLE_PUBLIC_BOOK_LIMIT` (6), `THROTTLE_REFRESH_LIMIT` (20). The integration runner starts the main app with very high values so the 21 smoke tests exercise the real concurrency paths.
4. **Real throttle test:** `test/integration/throttle.mjs` cannot share the main app (limits are high), so the runner starts a SECOND app instance with `THROTTLE_PUBLIC_BOOK_LIMIT=3` and `THROTTLE_LOGIN_LIMIT=3` for this file only, and asserts the 4th request gets 429 with `code:'rate_limited'`.
5. **Prove the fix:** add `test/integration/public-booking-race.mjs` that fires 8 concurrent `/public/book` requests with distinct valid people for the SAME doctor and period, requires that AT LEAST 5 return 201 (so the test cannot pass vacuously), and that all returned `date+time` pairs are unique and unique in the database (query via an authenticated `GET /appointments` as admin).
6. `npm test` = `test:unit` then `test:integration`. Add `tsconfig.build.json` and point `nest build`/`build` at it so specs are not shipped.
7. `test/helpers.mjs` exports `call`, `login`, `nextWorkday(n)`, `uniquePerson()`; do NOT modify smoke.mjs to use it.
**Acceptance:** from a clean checkout with only Docker running: `docker compose -f docker-compose.test.yml up -d && npm ci && npm test` is green, the runner leaves no leftover databases (show `\l`), and killing it mid-run (Ctrl-C) also cleans up. Show the race test's actual 201 count.
**Commit:** `test(infra): step-05 unit + integration runner, fix vacuous throttle masking`

## STEP 6 — P2.6 CI  (effort: medium)
**Goal:** GitHub Actions pipeline that fails on any regression.
**SCOPE:** `.github/workflows/ci.yml` at the REPO ROOT (new). Nothing else.
**Requirements**
- Triggers: `pull_request` and `push` to `main`. `concurrency` group cancelling superseded runs. `defaults.run.working-directory: nabd-backend`. Permissions: `contents: read` only.
- Services: `postgres:16` with health check, exposed on 5432, credentials via workflow env (test-only values). Set `TEST_DB_ADMIN_URL` accordingly so the step-5 runner works unchanged.
- Steps in order: `actions/checkout@v4`; `actions/setup-node@v4` with Node 22 and npm cache keyed on `nabd-backend/package-lock.json`; `npm ci`; `npm run typecheck`; `npm run build`; `npm run test:unit`; `npm test` (integration); migration drift check (`npm run migration:check` must fail the job when entities and migrations differ).
- Do NOT add a lint step yet (step 8 adds it). Do NOT add deployment, secrets, or caching beyond npm.
- Add a comment block at the top of the file explaining each job step in one line.
**Acceptance:** you cannot run GitHub Actions here, so validate statically: YAML parses (`node -e` with a YAML check using only built-ins or a one-off python `yaml.safe_load`), every `run:` command exists as an npm script, and `working-directory` paths exist. State clearly in the report that the workflow is UNVERIFIED on GitHub.
**Commit:** `ci: step-06 github actions pipeline`

## STEP 7 — P2.7 Structured logging, requestId, health/ready  (effort: medium)
**SCOPE:** `src/main.ts`, `src/app.module.ts`, `src/common/` (logging config), `src/health/` (new), `package.json` (you MAY add `nestjs-pino`, `pino-http`, `pino`; `pino-pretty` as devDependency only), `.env.example`, filter from step 2 (add requestId + use the Nest logger), tests.
**Requirements**
1. `nestjs-pino` as the app logger. JSON in production, pretty in development, silent when `LOG_LEVEL=silent` (the test runner sets it).
2. `requestId`: reuse inbound `X-Request-Id` only if it matches `/^[A-Za-z0-9_-]{8,64}$/`, else generate a UUID; echo it in the `X-Request-Id` response header and include it in error envelopes and every log line of that request.
3. **Redaction (non-negotiable):** never log request/response bodies; redact `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, and any key named `password`, `token`, `refreshToken`, `passwordHash`. Log only method, route template, status, duration, userId (number) and role.
4. Health: `GET /api/health` (liveness, no DB, `@Public`, `@SkipThrottle`) and `GET /api/ready` (readiness: `SELECT 1` through the DataSource with a 2-second timeout; 200 `{ok:true}` or 503 `{ok:false, code:'not_ready'}`; `@Public`, `@SkipThrottle`).
5. Log security-relevant events at `warn`: failed login (username only if it exists-or-not is NOT revealed — log a hash prefix of the username, not the name), refresh reuse detection, forbidden access.
**Tests:** unit test for redaction config (feed a fake req/res with secrets and assert none appear in the serialized log line); integration test: `/api/ready` 200; `X-Request-Id` echoed; hostile inbound id is replaced; error envelope contains the same requestId; a login with a wrong password produces a log line without the password (capture child-process stdout in a dedicated runner instance with `LOG_LEVEL=info`).
**Commit:** `feat(observability): step-07 structured logging, request ids, readiness`

## STEP 8 — P2.8 ESLint + Prettier  (effort: medium)
**SCOPE:** `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, `package.json` scripts and devDependencies (you MAY add `eslint`, `@eslint/js`, `typescript-eslint`, `prettier`, `eslint-config-prettier`), `.github/workflows/ci.yml` (add the lint step), and source files ONLY for mechanical lint/format fixes.
**Requirements**
1. Prettier config: `singleQuote: true`, `semi: true`, `trailingComma: 'all'`, `printWidth: 140`, `endOfLine: 'lf'`. Scripts: `format`, `format:check`.
2. ESLint v9 flat config with `typescript-eslint` recommended + type-aware rules where cheap. Required rules as errors: `@typescript-eslint/no-explicit-any`, `@typescript-eslint/no-floating-promises`, `@typescript-eslint/no-misused-promises`, `no-console` (allow in `scripts/` and `src/seed/`), `eqeqeq`. Scripts: `lint`, `lint:fix`.
3. **Two separate commits, in this order:** (a) `style: apply prettier` — formatting only; prove it is behavior-neutral by running the full gate and `git diff -w --stat` showing only whitespace/wrapping; (b) `chore(lint): step-08 eslint` — fix findings.
4. For each `no-explicit-any`: prefer a real type (`Record<string, unknown>`, an interface, `unknown` + narrowing). Where `any` is genuinely required (e.g. a TypeORM jsonb column), use `// eslint-disable-next-line @typescript-eslint/no-explicit-any -- <specific reason>`. Blanket file-level disables are forbidden. Report the final count of justified disables.
5. `no-floating-promises` findings are potential real bugs: for each, decide await/void with a comment, and list them in the report.
6. Add `npm run lint` and `npm run format:check` to the CI workflow before the tests.
**Acceptance:** `npm run lint` and `npm run format:check` exit 0; full gate green; reviewer PASS (specifically: no behavior change in the style commit).
**Commits:** `style: step-08 apply prettier` then `chore(lint): step-08 eslint config and fixes`

## STEP 9 — P3.1 Settings API  (effort: medium)
**SCOPE:** `src/settings/` (new module/controller/service/DTOs), `src/realtime/realtime.gateway.ts` (add `settings` to the audience map only), `src/appointments/slots.service.ts` (read via the new service), `src/app.module.ts` (register), `test/integration/settings.mjs`, `DESIGN.md` API table.
**Endpoints**
- `GET /api/settings/brand` — any authenticated user; returns `{name, logo, open, close}`.
- `PUT /api/settings/brand` — `@Perm('manage')`; full replace of the whitelisted object.
- `GET /api/public/settings` — `@Public`; returns ONLY `{name, open, close}` (no logo data) for the public website.
**Validation (DTO, 400 `validation_failed` or specific codes)**
- `name`: string 0–120. `open`,`close`: integers 0–24 with `open < close` else 400 `invalid_hours`.
- `logo`: empty string or a data URL matching `^data:image/(png|jpeg|webp);base64,` with decoded size ≤ 512 KB. **SVG is rejected** (script injection risk). Verify the base64 decodes.
- Unknown properties rejected (whitelist).
**Behavior**
- On `PUT`, respond with the saved object plus `outsideHours`: the number of FUTURE active appointments that now fall outside the new hours (informational; do not move or cancel anything).
- Broadcast `doc:upsert {tbl:'settings', doc:{key:'brand', ...}}` to ALL roles after the DB write commits (extend the AUDIENCE map: roles = all six, no doctor-room duplication, no field filter).
- `SlotsService.workHours()` must use the same service so a change is effective on the next `/appointments/slots` call (no stale cache; if you add a cache, invalidate it on PUT and test it).
- Audit: record `settings.brand.update` in `audit_log` with the userId and which keys changed (never the logo bytes).
**Tests:** reception PUT -> 403; admin PUT valid -> 200; `open>=close` -> 400 `invalid_hours`; SVG logo -> 400; oversize logo -> 400; after setting `close: 12`, `GET /appointments/slots` for a future workday no longer offers times at/after 11:30; public endpoint works without auth and omits logo; a connected reception socket receives the settings upsert; restore defaults at the end of the test file.
**Commit:** `feat(settings): step-09 brand and working-hours API`

## STEP 10 — P3.2 Keyset pagination for appointments  (effort: high)
**SCOPE:** `src/appointments/**`, a NEW migration (index), `test/integration/appointments.pagination.mjs`, `DESIGN.md`.
**Compatibility rule (critical):** the existing `GET /api/appointments` without pagination parameters MUST keep returning a plain array so smoke.mjs stays valid. Pagination is OPT-IN: when `limit` or `cursor` is present, return the envelope `{ items, nextCursor }`.
**Requirements**
- Stable ordering: `date ASC, time ASC, id ASC`. Cursor = opaque base64url of JSON `{d,t,i}` of the last item. Query uses row-value comparison `(a.date, a.time, a.id) > (:d, :t, :i)` — confirm TypeORM parameter binding works for it by testing, not assuming.
- `limit` default 100, max 500 (above max -> clamp, not error). Fetch `limit+1` to compute `nextCursor` (null on the last page).
- Malformed or tampered cursor -> 400 `bad_cursor`. Validate shape and types; never interpolate cursor values into SQL.
- New optional filters (work in both modes): `status` (must be one of `ApptStatus` values, else 400 `bad_status`), `patientId` (int).
- Doctor scoping is unchanged and cannot be bypassed via `doctorId` or a crafted cursor (doctor role always forced to own `doctorId`).
- Keep the legacy mode's cap at 1000 and add the response header `Deprecation: true` plus a TODO referencing P11.1.
- Migration: add the composite index supporting the ordering and filters (`date,time,id`) and an index on `patientId`. Show `EXPLAIN` for a paged query on a table with ≥ 50k generated appointment rows (generate with a throwaway script in `scripts/`, not in `src/`, in a throwaway database) proving an index scan rather than a full sort; include the plan in the report.
**Tests:** create ≥ 25 appointments over several days for two doctors; paging with `limit=10` visits every row exactly once in correct order with no duplicates; last page has `nextCursor:null`; bad cursor -> 400; doctor-role paging only ever sees own rows, even when passing another `doctorId`; `status` and `patientId` filters; legacy no-param call still returns an array.
**Commit:** `feat(appointments): step-10 keyset pagination`

---

## Final report after step 10
Produce `.opencode/plans/steps-01-10.final.md` (max 60 lines): per step — commit hash, tests added, deviations from this spec with reasons, risks. Then update `BACKEND_MASTER_PLAN.md` §9/§14 and mark P2.1–P2.8, P3.1, P3.2 as `[x]` ONLY for items whose gate truly passed (mark others `[~]` with a note). Then STOP.
