| step | title | status | commit hash | notes |
|---|---|---|---|---|
| 34 | P6.1 Invoice schema | DONE | f40aa34 | Added patientId, discount, refunded, closedAt, closedBy to Invoice; migration 1795111000000; migration:check no drift. |
| 35 | P6.1 Invoice create | DONE | fade4ce | POST /invoices (invoices.write), validation, manual lines, transaction, visit uniqueness. invoices.create.mjs green. |
| 36 | P6.1 Invoice rebuild | DONE | ca5df07 | POST /invoices/:id/recalc, PATCH /invoices/:id/items; auto/manual line rebuild, closed invoice guards. |
| 38 | Fulfillment/Results, Notifications & Post-Commit Realtime | DONE | 1ef42a8 | Result entry, validation, finalization/completion transition, 409 lock on finalized/cancelled records, lab_done notification after commit, lab:done realtime broadcast after commit. lab.postcommit.mjs green. |
| 39 | Visit Context Retrieval & Report Output | DONE |  | GET /visits/:id/lab (visit perm, doctor own/admin), GET /lab/:id/report (lab.print), snapshot preservation, foreign doctor 404, role negatives. lab.report.mjs green. |
| 40 | P6.7 Nightly integrity audit | DONE | f02c740 | IntegrityService with invoice net/stock checks; integrity_reports table; POST /admin/jobs/integrity; GET /admin/integrity/latest. |
| 41 | P7.1 Suppliers and supplies | DONE | 3a26c3e | Suppliers/supplies CRUD, identityKey, supply_movements, consume endpoint, permissions. |
| 42 | P7.2 Purchase orders | DONE | 2f38f5a | Purchase CRUD, receive with stock updates, cancel (draft only), OCC version. |
| 43 | P7.3 Supplier payments | DONE | a6d974a | Purchase payments with gapless receipt numbers, overpay guard, separate ledger. |
| 44 | P7.4 Supply consumption | DONE | d7b6144 | Consume endpoint with FOR UPDATE, insufficient_stock guard, low-stock notification. |
| 45 | P7.5 PO print + isolation | DONE | 0c61811 | GET /purchases/:id/print with brand, supplier, totals, paid, remaining. |