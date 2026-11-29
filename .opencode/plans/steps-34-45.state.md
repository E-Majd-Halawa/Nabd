| step | title | status | commit hash | notes |
|---|---|---|---|---|
| 34 | P6.1 Invoice schema | DONE | f40aa34 | Added patientId, discount, refunded, closedAt, closedBy to Invoice; migration 1795111000000; migration:check no drift. |
| 35 | P6.1 Invoice create | DONE | fade4ce | POST /invoices (invoices.write), validation, manual lines, transaction, visit uniqueness. invoices.create.mjs green. |
| 36 | P6.1 Invoice rebuild | DONE | ca5df07 | POST /invoices/:id/recalc, PATCH /invoices/:id/items; auto/manual line rebuild, closed invoice guards. |