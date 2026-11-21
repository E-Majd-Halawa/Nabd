# Step 6 — P2.6 CI

## Scope
- `.github/workflows/ci.yml` at repo root (new). Nothing else.

## Plan
- GitHub Actions: PR + push to main, concurrency cancel, contents:read,
  defaults working-directory nabd-backend, postgres:16 service with health check.
- Steps: checkout, setup-node 22 (npm cache), npm ci, typecheck, build,
  test:unit, npm test, migration:check.
- TEST_DB_ADMIN_URL + JWT_SECRET env for the runner.
- Validate: python yaml.safe_load, npm script names, working-directory path.

## Notes
- UNVERIFIED on GitHub; state that explicitly in the report.
- No lint step (Step 8).
