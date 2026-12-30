# demo-purge (Batch D1, items 1–5 of MODIFICATIONS-DEMO-LINK.md)

Scope: branch fix/demo-purge from a3baf81. Touch only D1 files + mechanically required imports/tests/docs. Never touch DEMO_USERS / backend account seeds / login-logout. Never delete owner DB rows. No new deps.
Baseline: frontend build PASS; backend typecheck/build/unit PASS (94); integration pending; known red lint 18 errors, format:check 31 files (pre-existing).

1. Item 1 (public demo purge): remove fake arrays/dict demo strings/announcements/blog/BA demo/Unsplash/live-strip simulation/fake vitals in `script.js` + components; hide empty sections; keep admin-driven safe rendering. Build + grep + commit.
2. Item 2 (services): drop `services` fake array, `SVC_IMG`, template borrowing; render only real admin services with safe text; empty services section hidden. Build + commit.
3. Item 3 (backend seed): keep accounts verbatim; gate demo catalog/services behind `SEED_DEMO_CATALOG=true` + non-production; keep exam service/billing setting only if tests require (document); integration runner sets catalog flag for existing tests; add fresh-DB accounts-only test evidence; docs. typecheck/build/unit/integration + commit.
4. Item 4 (local panel seed): remove fake doctors/inventory/suppliers/medicines/labtests/services from `seed.js`; keep clinical templates editable (owner default #1); remove flow.js demo seeding triggers (dashboard/reports) or gate off; zero local seed in server mode; demo accounts login unchanged. Build + commit.
5. Item 5 (booking/dead links): prove refs; make `book.html` use public API or remove; fix `patients.html:56`; audit `layout.js` soon/href dead links; document inventory. Build + commit.
6. Final: A–D evidence, six-role login/logout behavioral check (no passwords printed), grep evidence, git status, report + master plan §9/§14 update.

Status (2026-12-30): COMPLETE (items 1–5 committed: 8c00748, 1f9b80b, 5caf8e1, 2645dbf, b9b1009; docs commit follows).
Evidence: frontend build PASS; backend typecheck/build PASS; unit 94/94 PASS; integration ALL PASSED; fresh-DB default seed accounts-only (6 users, 0 demo catalog); SEED_DEMO_CATALOG=true restores 3 clinics/3 specialties/3 doctors/4 services; backend six-role + panel seven demo-account login/logout PASS; public grep zero matches; lint 18 / format 31 unchanged pre-existing.
Decisions: clinical templates editable; blog/BA/announcements hidden, empty services hidden; no owner DB rows deleted (owner review of pre-existing demo rows); AI chat deferred D4; static marketing deferred D4.
