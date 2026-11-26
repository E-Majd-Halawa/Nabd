| step | title | status | commit hash | notes |
|---|---|---|---|---|
| 11 | P3.3 Duplicate-patient detection | DONE | 5f739d6 | Migration, service, controller, booking update, tests green. |
| 12 | P3.4 Automatic no-show | DONE | bc99bd5 | NoShowService, admin trigger, scheduler, tests green. |
| 13 | P3.5 Online bookings | DONE | 327a610 | Filters, by-ref, patient_incomplete, tests green. |
| 14 | P3.6 Waitlist | DONE | c0a624b | CRUD, duplicate, slot-freed matching, tests green. |
| 15 | P3.7 Live queue | DONE | 517dc58 | Arrival/ticket transaction, queue endpoint, queue:update, tests green. Ticket numbering follows spec (per clinic day) though frontend uses per-doctor booking order — documented deviation/open question. |
| 16 | P3.8 Doctor status rights + visit fee by id | DONE | 06f5bc6 | Transition table, app_settings migration & seed, billing settings GET/PUT, visit start fee by service id, tests green. |
| 17 | P3.9 Printable slip & patient card data | DONE | 9e40d00 | slip/card endpoints, address column + migration, field filtering, doctor scoping, tests green (37/0). |
| 18 | P3.10 Daily summary | DONE | e833374 | reports/daily endpoint, payments/refunds/expenses tables, TZ aggregation, byDoctor, tests green (27/0). |
| 19 | P4.1 Medicines catalog | DONE | de3ab81 | medicines CRUD, identity key, filters/pagination, summary, med_batches/stock_movements tables, tests green (23/0). |
| 20 | P4.2 Receive stock + idempotency | DONE | pending | Batch receive (FOR UPDATE + ON CONFLICT upsert on uq_med_batch_lot), stock recompute, idempotency_keys + IdempotencyService, CHECK qty/stock >= 0, invariant script, tests green (53/0, invariant OK). Reviewer PASS; fixed expiry-on-replay, endpoint scoping, type guards, status passthrough. |
