# Step 7 — P2.7 Structured logging, requestId, health/ready

## Scope
- `src/main.ts`, `src/app.module.ts`, `src/common/logging.ts` (new),
  `src/health/*` (new), `src/common/http-exception.filter.ts`,
  `src/auth/auth.service.ts`, `src/common/guards/permissions.guard.ts`,
  `src/common/logging.spec.ts` (new), `.env.example` (already has LOG_LEVEL).

## Plan
1. `src/common/logging.ts`: requestId regex/generate, redact paths, pino options
   (JSON prod / pretty dev / silent).
2. nestjs-pino LoggerModule in AppModule; bufferLogs + useLogger in main.ts.
3. RequestId middleware sets req.id + X-Request-Id response header (validated).
4. HttpExceptionFilter reads req.id and uses Nest Logger.
5. HealthController: /api/health (liveness) and /api/ready (SELECT 1, 2s, 503).
6. Warn logs: failed login (username hash prefix), refresh reuse, forbidden access.
7. Redaction unit test capturing serialized log line.
8. Integration tests: ready 200, X-Request-Id echo/replace, envelope requestId,
   wrong-password login log without password (LOG_LEVEL=info instance).
9. Update runner waitForReady to require 200 now that /api/health exists.

## Notes
- nestjs-pino 4.6.0 (Nest 10 compatible); pino 8.
