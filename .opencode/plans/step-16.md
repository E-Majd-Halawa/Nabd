# Step 16 plan
- Frontend evidence: myday.js:startVisit (doctor starts visit -> appointment 'تم الحضور'); dashboard.js:184 excludes doctors from status buttons. appointments.js:113-115 still renders status buttons for `appointments.status`, noted as an open discrepancy; keep the narrower current rule (no widening).
- Add src/appointments/transitions.ts with APPT_STATUSES + ALLOWED[role][from] = to[] and canTransition/isKnownTransition.
- Replace service-local TRANSITIONS; doctor row only محجوز -> تم الحضور; admin/reception keep current set; other roles empty.
- Unit test every role x from x to against an explicit expected matrix.
- Add app_settings(key,value jsonb) entity + migration; backfill billing from service named كشف when unset.
- GET /settings/billing (brand.view) -> {visitServiceId|null}; PUT (manage) validates service -> 400 service_not_found.
- Seed ensures the كشف service (price 50.00) and billing setting exist.
- visits.start reads the configured service price inside the visit transaction; missing setting/service -> 409 visit_service_not_configured; invoice total rounded to 2 decimals.
- Integration tests: billing roles/validation, invoice uses configured price, unset -> 409, doctor transition negatives/arrival.
