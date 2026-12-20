import * as crypto from 'crypto';
import { IncomingMessage } from 'http';

export const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export function isValidRequestId(value: unknown): value is string {
  return typeof value === 'string' && REQUEST_ID_RE.test(value);
}

export function generateRequestId(): string {
  return crypto.randomUUID();
}

const SENSITIVE_KEYS = [
  'password',
  'token',
  'refreshToken',
  'passwordHash',
  'apiKey',
  'api_key',
  'aiApiKey',
  'ai_api_key',
  'aiApiKeyEnc',
  'ai_api_key_enc',
  'encryptedKey',
  'secret',
];

function scrubSecrets(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => scrubSecrets(v, seen));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.includes(k)) {
      out[k] = '[Redacted]';
    } else {
      out[k] = scrubSecrets(v, seen);
    }
  }
  return out;
}

function redactPathsFor(keys: string[], maxDepth: number): string[] {
  const paths: string[] = [];
  for (const key of keys) {
    // root level
    paths.push(key);
    // nested levels: *.key, *.*.key, ...
    let prefix = '';
    for (let depth = 0; depth < maxDepth; depth++) {
      prefix = prefix ? `${prefix}.*` : '*';
      paths.push(`${prefix}.${key}`);
    }
  }
  return paths;
}

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'req.body',
  'res.body',
  ...redactPathsFor(SENSITIVE_KEYS, 6),
];

export function buildPinoOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  const silent = process.env.LOG_LEVEL === 'silent';
  const level = process.env.LOG_LEVEL || (isProd ? 'info' : 'debug');

  const transport = !isProd && !silent ? { target: 'pino-pretty', options: { colorize: true, singleLine: true } } : undefined;

  return {
    level: silent ? 'silent' : level,
    transport,
    wrapSerializers: false,
    quietReqLogger: true,
    formatters: {
      log: (object: Record<string, unknown>) => scrubSecrets(object) as Record<string, unknown>,
    },
    redact: { paths: REDACT_PATHS, censor: '[Redacted]' },
    customAttributeKeys: { reqId: 'requestId' },
    customProps: (req: IncomingMessage & { user?: { id?: number; role?: string } }) => ({
      userId: req?.user?.id,
      role: req?.user?.role,
    }),
    serializers: {
      req: (req: { method?: string; route?: { path?: string } }) => ({
        method: req?.method,
        route: req?.route?.path,
      }),
      res: (res: { statusCode?: number }) => ({
        statusCode: res?.statusCode,
      }),
    },
  };
}
