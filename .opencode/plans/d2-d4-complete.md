# D2-D4 complete (no hosting, demo accounts untouched)
Base 88eb0a8, branch fix/panel-api-d2-complete.
Baseline: FE build ok; BE typecheck/build ok; unit 94/94; lint 18 errors; format 17 files.
D2: finance entities/routes (refunds/expenses/cashcloses), payments/invoices panel PATCH,
medicines/medbatches/stocklog, purchases/suppliers/supplies/supplylog wiring in api.js,
no silent local fallback in server mode.
D3: lab/rx/visits/notifications/waitlist/services/settings + remaining tables; remove bridge.html if unreferenced.
D4: placeholders, per-doctor schedule, booking search/cancel+privacy/consent.
Quality: XSS escaping audit, CSP, permission matrix tests, lint/format zero, E2E-ish integration, OpenAPI-lite.
Acceptance: embedded Postgres live proof all tables + 6 roles; package overlay zip+patch+Arabic README.
