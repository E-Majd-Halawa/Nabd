# Step 11 plan
- Move norm/normPhone to src/common/text.ts; keep re-export in norm.ts.
- Add Patient columns birth, mobileNorm, nameNorm + indexes; drop unique phone index.
- New migration with SQL mobileNorm backfill + TS batched nameNorm backfill.
- Implement duplicate detection in PatientsService (strong/possible, advisory lock).
- Booking uses mobileNorm+nameNorm.
- Controller: force query + /patients/duplicates.
- Tests: unit (existing) + patients.duplicates.mjs.