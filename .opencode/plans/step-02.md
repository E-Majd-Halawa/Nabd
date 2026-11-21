# Step 2 plan - P2.2 Unified error format

## Scope
src/common/errors.ts (new), src/common/http-exception.filter.ts (new), src/main.ts, unit spec.

## Plan
1. Create ERROR_CATALOG typed { [code]: {status, message_ar} } with structural + contract codes.
2. Implement global HttpExceptionFilter mapping all rules (HttpException code/string, validation details, payload too large, malformed json, throttler, internal_error, public-booking ok:false, stale current).
3. Register filter + ValidationPipe exceptionFactory in main.ts.
4. Add unit test covering each mapping rule; run via tsc + node --test.
5. Typecheck + build green.

## Risks
- No controllers yet (P1 baseline missing), so bare-string replacement N/A.
- Catalog will grow as future modules raise new codes.