| step | title | status | commit hash | notes |
|---|---|---|---|---|
| 34 | P6.1 Invoice schema | DONE | f40aa34 | Added patientId, discount, refunded, closedAt, closedBy to Invoice; migration 1795111000000; migration:check no drift. |
| 35 | P6.1 Invoice create | DONE | fade4ce | POST /invoices (invoices.write), validation, manual lines, transaction, visit uniqueness. invoices.create.mjs green. |