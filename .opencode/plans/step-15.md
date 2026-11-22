# Step 15 plan
- Add appointments.arrivedAt/ticketNo and visits.status/startedAt/finishedAt via migration + entity.
- Allocate ticketNo = max+1 per clinic date under advisory xact lock, in the same transaction as the arrival update.
- GET /queue/today (@Perm queue: admin/reception), per doctor, arrival order, first-name only, now/waiting/booked/done.
- Emit queue:update to reception/admin after commit on arrival, cancel, visit start/finish/reopen.
- Tests: arrival order, now, finished, privacy, 403, socket event, concurrent tickets.
- Allow arrived -> cancelled so an arrived appointment can be cancelled (spec event requirement).
