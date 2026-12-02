# Remediation pass 2 (P0/P1/P2) — plan

Scope: nabd-backend billing/patients/notifications/auth/env/indexes; nabd-react core; frontend legacy guards/XSS. No migration edits, no push, smoke.mjs untouched.

1. Billing: new `payments` columns/entity + FOR UPDATE insert; invoice total/sum/net unchanged; expose paid/remaining; idempotency replay; update buggy total assertion + add persistence tests.
2. Patients: add `nationalId` column/entity/DTO persistence; keep field governance (admin-only visibility) and null-safe mapper defaults.
3. Notifications: typed query parsing with 400 on bad limit/type/unread; hard cap 1..200.
4. Auth: single validated JWT secret provider shared by App/Auth/Realtime with production fail-fast.
5. Frontend: server-mode guard for legacy localStorage demo auth/seed; single-flight + per-attempt Idempotency-Key for pay/dispense/mutations; XSS escaping audit.
6. Perf/docs: new index migration only for missing hot paths; expand `.env.example`.
7. Gates: typecheck, build, lint, format:check, migration:check, npm test (TEST_DB_ADMIN_URL on 5432), frontend build; commit per logical step; update plan §9/§14.
