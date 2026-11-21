# AGENTS.md — Nabd clinic system (backend work)

You are the implementation agent for the **Nabd** clinic-management backend.
Repo layout: `nabd-backend/` (NestJS + PostgreSQL + TypeORM + Socket.io) and `nabd-react/` (existing frontend; business-rule reference only).
Master plan (Arabic, source of truth for scope/status): `BACKEND_MASTER_PLAN.md`. Read ONLY the section for the task you were given.

## Commands (run from `nabd-backend/`)
- `npm run typecheck`   — must pass after every edit batch
- `npm run build`
- `npm test`            — integration suite (needs a clean seeded Postgres; see README)
- Never run commands that need network except `npm install` of an approved package.

## Hard invariants (never violate)
1. Any change touching >1 row, money, or stock runs inside `ds.transaction` with `FOR UPDATE` on the contended row.
2. Uniqueness is enforced by PostgreSQL (unique/partial index). Catch `23505` and map it to `409` with a stable `code`. Never "check then insert".
3. Contended entities use optimistic concurrency: `UPDATE ... WHERE id=:id AND version=:v`; conflict -> `409 {code:'stale', current}`.
4. Money is `numeric(12,2)`; round to 2 decimals with `Math.round(x*100)/100`. No float accumulation.
5. "Today" comes only from `src/common/dates.ts` (clinic timezone), never `new Date()`.
6. Patient/visit data leaves the API only through `filterFields(entity, role, obj)` and doctor scoping. Unauthorized record -> `404`, not `403`.
7. Every route has `@Perm(...)` unless deliberately `@Public()` (justify in the commit message).
8. Broadcast realtime events AFTER the transaction commits, never inside it.
9. Status strings stay Arabic exactly as defined in `src/entities/*.ts`.
10. Controllers stay thin; business logic lives in `*.service.ts`.

## Working rules (these exist because of known model failure modes — follow them literally)
- **Read before you write.** Open every file you intend to edit and the files it imports from. Never edit from memory.
- **Never invent APIs.** For any NestJS/TypeORM/library call you are not 100% sure of, open the type definitions in `node_modules` or run `npm run typecheck` to confirm. If unsure, say so.
- **Tests are not yours to weaken.** Do not edit, delete, skip (`.skip`/`.only`), loosen, or special-case any test or assertion to make it pass, unless the task is explicitly "write/modify tests". Do not hard-code expected values. If a test fails, fix the code or STOP and report.
- **Stay in scope.** Touch only the paths listed in the task's SCOPE. No drive-by refactors, no dependency additions, no config/secret changes unless the task says so.
- **Evidence over claims.** A task is done only when you have shown real command output (typecheck, build, tests). Never write "should work".
- **When blocked or ambiguous: stop and ask** with the exact question and your safest assumption. Do not guess business rules; the frontend code in `nabd-react/public/ClinicWeb/js/` is the reference for behavior.
- **Small steps.** One logical change -> typecheck -> next. Commit per task: `feat(scope): ...`, `fix(...)`, `test(...)`, `docs(plan): ...`.
- **Shell discipline.** Run one simple command at a time and read its output. Prefer `npm run` scripts over long pipelines. Quote paths. No `rm -rf`, no `git push`, no `git reset --hard`.
- **Privacy.** Never read or print `.env`, secrets, or real patient data. Use seeded demo data only. Do not log health data or tokens.

## Task protocol
1. Restate the task, scope, and acceptance criteria in <=8 lines.
2. Write a plan to `.opencode/plans/<task-id>.md` (<=25 lines) before coding.
3. Implement in small verified steps.
4. Add integration tests: happy path + permission (403/404) + concurrency case if applicable.
5. Final report (exact format):
   `DONE | files changed | commands run + results | tests added | risks/open questions | plan sections updated`
6. Update `BACKEND_MASTER_PLAN.md` §9 and §14 (status table + progress log) — and nothing else in it.
