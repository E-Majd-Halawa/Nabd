import { test } from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { buildPinoOptions, REDACT_PATHS } from './logging';

void test('redaction config removes secrets from serialized log lines', () => {
  // Force transport-free options so the injected stream is actually used.
  const prevNodeEnv = process.env.NODE_ENV;
  const prevLogLevel = process.env.LOG_LEVEL;
  process.env.NODE_ENV = 'production';
  process.env.LOG_LEVEL = 'info';

  const lines: string[] = [];
  const stream: pino.DestinationStream = {
    write(chunk: string) {
      lines.push(chunk);
      return true;
    },
  };

  const logger = pino(buildPinoOptions(), stream);

  process.env.NODE_ENV = prevNodeEnv;
  process.env.LOG_LEVEL = prevLogLevel;

  logger.info(
    {
      req: {
        method: 'POST',
        url: '/api/auth/login',
        headers: {
          authorization: 'Bearer super-secret-token',
          cookie: 'nabd_rt=super-secret-cookie',
        },
        body: {
          username: 'admin',
          password: 'super-secret-password',
        },
      },
      res: {
        statusCode: 401,
        headers: { 'set-cookie': 'nabd_rt=super-secret-cookie' },
        body: { token: 'super-secret-body-token' },
      },
      user: { id: 1, role: 'admin', passwordHash: 'super-secret-hash' },
      token: 'super-secret-access-token',
      refreshToken: 'super-secret-refresh-token',
      a: { b: { c: { d: { password: 'deep-nested-secret' } } } },
    },
    'login attempt',
  );

  const serialized = lines.join('');
  for (const secret of [
    'super-secret-token',
    'super-secret-cookie',
    'super-secret-password',
    'super-secret-hash',
    'super-secret-access-token',
    'super-secret-refresh-token',
    'super-secret-body-token',
    'deep-nested-secret',
  ]) {
    assert.equal(serialized.includes(secret), false, `secret leaked: ${secret}`);
  }
  assert.match(serialized, /\[Redacted\]/);
});

void test('redaction paths are configured', () => {
  assert.ok(REDACT_PATHS.includes('req.headers.authorization'));
  assert.ok(REDACT_PATHS.includes('req.headers.cookie'));
  assert.ok(REDACT_PATHS.includes('res.headers["set-cookie"]'));
  assert.ok(REDACT_PATHS.includes('req.body'));
  assert.ok(REDACT_PATHS.includes('res.body'));
  assert.ok(REDACT_PATHS.includes('password'));
  assert.ok(REDACT_PATHS.includes('passwordHash'));
});
