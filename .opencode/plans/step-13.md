# Step 13 plan
- Add source/bookingRef to appointments; gender/mobile/regStatus to patients.
- Migration AddOnlineBookingColumns.
- GET /appointments filters source/regStatus (bad_* 400), doctor ignores regStatus.
- GET /appointments/by-ref/:ref (admin/reception, throttle 30/min).
- transition to arrived for online+incomplete -> 409 patient_incomplete.
- Public booking sets source online + bookingRef.