import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, BadRequestException } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { DataSource } from 'typeorm';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { isValidRequestId, generateRequestId } from './common/logging';
import { PENDING_MIGRATIONS_MESSAGE, shouldEnforceMigrations } from './common/migrations';

// Fail fast instead of serving 500s when the database schema is behind the code.
async function assertNoPendingMigrations(app: NestExpressApplication) {
  if (!shouldEnforceMigrations()) return;
  const dataSource = app.get(DataSource);
  if (!dataSource.isInitialized) return;
  if (await dataSource.showMigrations()) {
    await app.close();
    throw new Error(PENDING_MIGRATIONS_MESSAGE);
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  await assertNoPendingMigrations(app);

  app.use(
    (req: { headers: Record<string, unknown>; id?: string }, res: { setHeader: (k: string, v: string) => void }, next: () => void) => {
      const incoming = req.headers['x-request-id'];
      const id = isValidRequestId(incoming) ? incoming : generateRequestId();
      req.id = id;
      res.setHeader('X-Request-Id', id);
      next();
    },
  );

  // Baseline security headers (no external dependency). The API only returns
  // JSON/files, so framing and MIME sniffing are never needed.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // Same policy as frontend/nginx.conf ('unsafe-inline' for legacy
    // ClinicWeb inline scripts/styles; everything else same-origin).
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    );
    next();
  });

  const corsOrigin = process.env.CORS_ORIGIN;
  if (corsOrigin) {
    app.enableCors({
      origin: corsOrigin
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      credentials: true,
    });
  }
  app.enableShutdownHooks();
  app.setGlobalPrefix('api');
  app.useBodyParser('json', { limit: '2mb' });
  app.useBodyParser('urlencoded', { limit: '2mb', extended: true });
  app.use(cookieParser());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => new BadRequestException({ code: 'validation_failed', errors }),
    }),
  );
  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  // Optional same-origin static hosting for the built frontend (public site +
  // /ClinicWeb). Set STATIC_DIR to the frontend `dist` directory in production
  // so sameSite=strict refresh cookies and relative `/api` calls stay on one
  // origin. When unset (tests/dev with Vite) nothing is served from here.
  const staticDir = process.env.STATIC_DIR;
  if (staticDir) {
    const resolved = path.resolve(staticDir);
    if (fs.existsSync(resolved)) app.useStaticAssets(resolved, { index: ['index.html'] });
  }
  await app.listen(port);
}
void bootstrap(); // entry point; errors are logged by Nest during bootstrap
