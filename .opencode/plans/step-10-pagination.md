# Step 10 — P3.2 Keyset pagination for appointments

## Scope
- `src/appointments/**`, NEW migration (index), `test/integration/appointments.pagination.mjs`,
  `DESIGN.md`.

## Plan
1. Add `APPT_STATUSES` + `bad_cursor`/`bad_status` codes.
2. Service: `list()` keeps legacy (cap 1000). Add `listPaged()` with status/patientId/doctorId
   filters, cursor validation (base64url JSON {d,t,i}), limit 1..500 (default 100, clamp),
   fetch limit+1, row-value cursor predicate, orderBy date,time,id, nextCursor.
3. Controller: opt-in pagination when `limit` or `cursor` present -> envelope
   {items,nextCursor}; legacy returns array + `Deprecation: true` header + TODO P11.1.
4. Doctor scoping forced in both modes; cursor cannot bypass.
5. Migration: composite index (date,time,id) + patient_id index.
6. EXPLAIN on >=50k generated rows in a throwaway DB; include plan.
7. Integration test: >=25 appts, 2 doctors, paging visits every row once, bad cursor 400,
   doctor scoping, filters, legacy array.
8. Update DESIGN.md.

## Notes
- Use expanded OR predicate if TypeORM tuple binding fails; verify by test.
- Status enum values: محجوز, تم الحضور, ملغى, لم يحضر.
