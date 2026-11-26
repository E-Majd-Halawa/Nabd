# Step 17 — P3.9 Printable slip & patient card data

## Scope
- src/appointments/appointments.controller.ts (new GET :id/slip)
- src/appointments/appointments.service.ts (slip() method)
- src/appointments/appointments.module.ts (Doctor/Clinic/Specialty + SettingsService already)
- src/patients/patients.controller.ts (new GET :id/card)
- src/patients/patients.service.ts (card() method)
- tests/integration/print-slip-card.mjs (new)
- DESIGN.md (API table)

## Approach
- slip: load appt, doctor-scoping (doctor own only else 404), load doctor/specialty/clinic, brand from SettingsService, patient via filterFields('patient', role). Return {clinic, appointment, doctor, patient}.
- card: reuse patients.service.get (scoping), upcoming active appts (date>=today, active), audit log via Logger, filterFields patient.
- No new tables; no PDF. Audit best-effort (no audit_log table exists; matches settings.service convention).
- Perm: appointment.view / patient.view.

## Tests
- day offset: pick unused non-Friday in 12-27 (grep test files). Role filtering, other-doctor 404, brand present, no leak, cancelled slip returns status.