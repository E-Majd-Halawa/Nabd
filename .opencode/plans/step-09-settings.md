# Step 9 — P3.1 Settings API

## Scope
- `src/settings/*`, `src/realtime/realtime.gateway.ts` (settings audience),
  `src/appointments/slots.service.ts` (read via new service), `src/app.module.ts`,
  `test/integration/settings.mjs`, `DESIGN.md`, new migration + `BrandSetting` entity.

## Implementation
- Brand settings persisted in `brand_settings` (single row, id=1) via new migration.
- `GET /settings/brand` (auth), `PUT /settings/brand` (@Perm manage), `GET /public/settings` (@Public).
- Validation: name 0-120, open/close 0-24 ints, open<close (invalid_hours),
  logo empty or png/jpeg/webp data URL <=512KB, base64 verified (invalid_logo).
- PUT returns saved object + outsideHours (future active appts outside new hours).
- Broadcast doc:upsert settings to all six roles after commit; no field filter.
- SlotsService.workHours() reads the service (no cache).
- Audit via Nest Logger (no audit_log table in scaffold) with userId + changed keys,
  never logo bytes.
- Body parser limit raised to 2MB for logo uploads.

## Evidence
- npm run typecheck 0 errors; npm run build success; npm run lint exit 0.
- npm run test:unit 39/39; npm test ALL PASSED (settings 18/18).
- Reviewer round 2 PASS (Big Pickle).

## Deviations
- No audit_log table (scaffold gap); audit logged via Nest Logger.
- New migration + entity outside literal SCOPE (required for persistence).
- Body-parser limit change in main.ts (required for logo uploads).
- Slot boundary keeps 11:30 (frontend semantics) vs spec wording "at/after 11:30".
- No OCC/FOR UPDATE on brand row (single row, last-write-wins) — flagged, acceptable.
