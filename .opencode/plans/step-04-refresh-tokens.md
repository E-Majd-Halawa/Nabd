# Step 4 — P2.4 Refresh tokens & logout

## Scope
- `src/auth/**`, `src/entities/core.entities.ts`, one NEW migration (do not edit `Init`),
  `src/main.ts`, `.env.example`, `test/integration/auth.refresh.mjs`.

## Implementation
- Access JWT stays 15m (`JWT_EXPIRES`, default `15m`); login still returns `{ token, user }`.
- Opaque 256-bit refresh token (`crypto.randomBytes(32).toString('base64url')`); only its
  SHA-256 hex hash is stored in `sessions.token_hash`.
- Cookie `nabd_rt`: HttpOnly, SameSite=Strict, Path=/api/auth, Secure in production.
- `POST /auth/refresh`: `@Public`, 20/min throttle, `ds.transaction` + pessimistic write
  lock, `crypto.timingSafeEqual`; rotation in the same `familyId`; reused/expired token
  revokes the whole family inside that transaction and returns `refresh_reuse_detected`.
- `logout` revokes the current family and clears the cookie; `logout-all` revokes all
  sessions and bumps `tokenVersion` inside a transaction.
- New migration adds session lookup indexes and a `users` trigger: password/role/is_active
  changes revoke that user's sessions and bump `token_version` (no users module exists yet).
- `cleanupExpired()` deletes sessions whose `expires_at` is older than 7 days (not scheduled).

## Evidence
- `npm run typecheck`: 0 errors. `npm run build`: success.
- Clean DB: migrations + seed OK; `migration:revert`/`migration:run` round-trip OK;
  `migration:check`: no schema changes.
- `auth.refresh.mjs`: 34/34 PASS (login contract, cookie flags/Max-Age, rotation,
  reuse/family death, logout, logout-all, concurrency, invalid token, stale-cookie clear).
- `visits-billing.mjs` regression: 15/15 PASS.
- Refresh throttle: 21 rapid requests -> 20 x 401, 1 x 429 (20/min enforced).
- Reviewer round 1: FAIL (#1 family revoke outside tx; #3 no session tokenVersion).
  Fixed: family/expiry revokes now commit inside the transaction; sessions store
  `tokenVersion` and stale sessions get 401 + family revoke; logout is ownership-checked
  and transactional; `revokeUserSessions` is transactional + bumps version; stale cookies
  cleared; cookie Max-Age added; catalog messages fixed; indexes idempotent.
- Blocker verification: stale tokenVersion refresh 401 with family 1/1 revoked; expired
  refresh 401 with `revoked_at` persisted.
- Trigger verified: disabling doctor -> `/auth/me` 401, refresh 401, session revoked,
  `tokenVersion` bumped; restored afterwards.

## Reviewer status
- Round 1 with `opencode/deepseek-v4.1-flash-free`: FAIL; blockers #1 and #3 fixed above.
- Round 2 with `opencode/deepseek-v4.1-flash-free`: **VERDICT: PASS**; both round-1
  blockers verified FIXED. Remaining MINOR/NIT items (not blocking, recorded for follow-up):
  realtime WS handshake does not check `tokenVersion` (out of scope, pre-existing); bare
  `UnauthorizedException` falls back to `code:'internal_error'` (Step 2 filter gap); no
  `npm test`/smoke script (Step 5); tests lack expired-row/trigger/Max-Age-value cases;
  `REFRESH_TTL_DAYS` parse lacks a guard; sessions FK inherited from `Init`.
- No git repository exists, so the required per-step commit cannot be made.
