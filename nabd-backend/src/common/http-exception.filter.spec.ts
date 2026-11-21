import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

interface ErrorBody {
  statusCode?: number;
  code?: string;
  message?: string;
  details?: unknown;
  current?: unknown;
  ok?: boolean;
  error?: string;
  requestId?: string;
}

interface CapturedResponse {
  statusCode: number;
  body: ErrorBody;
  status(code: number): CapturedResponse;
  json(payload: unknown): CapturedResponse;
  getHeader(): undefined;
}

function makeHost() {
  const res: CapturedResponse = {
    statusCode: 0,
    body: {},
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload as ErrorBody;
      return this;
    },
    getHeader() {
      return undefined;
    },
  };
  const req = { requestId: 'req-123', headers: {} };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => req,
    }),
  } as unknown as ArgumentsHost;
  return { host, res, req };
}

void test('plain string code exception -> code from string', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  f.catch(new HttpException('bad_refs', 400), host);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'bad_refs');
});

void test('HttpException with code in response -> keep code', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  f.catch(new HttpException({ code: 'slot_taken', message: 'x' }, 409), host);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, 'slot_taken');
});

void test('stale conflict keeps top-level current', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  f.catch(new HttpException({ code: 'stale', current: { id: 1 } }, 409), host);
  assert.equal(res.body.code, 'stale');
  assert.deepEqual(res.body.current, { id: 1 });
  const details = res.body.details as { current?: unknown };
  assert.deepEqual(details.current, { id: 1 });
});

void test('validation failure -> validation_failed with details', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  const errors = [{ property: 'name', constraints: { isString: 'name must be a string' } }];
  f.catch(new HttpException({ code: 'validation_failed', errors }, 400), host);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'validation_failed');
  const details = res.body.details as Array<{ field?: string; constraints?: string[] }>;
  assert.equal(details[0].field, 'name');
  assert.deepEqual(details[0].constraints, ['name must be a string']);
});

void test('throttler -> 429 rate_limited', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  f.catch(new HttpException('too many', HttpStatus.TOO_MANY_REQUESTS), host);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.code, 'rate_limited');
});

void test('payload too large -> 413', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  const e = Object.assign(new Error('big'), { status: 413, type: 'entity.too.large' });
  f.catch(e, host);
  assert.equal(res.statusCode, 413);
  assert.equal(res.body.code, 'payload_too_large');
});

void test('malformed json -> 400 malformed_json', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  const e = Object.assign(new Error('Unexpected token'), { status: 400, type: 'entity.parse.failed' });
  f.catch(e, host);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'malformed_json');
});

void test('public booking contract preserved', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  f.catch(new HttpException({ ok: false, error: 'noslot' }, 409), host);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.error, 'noslot');
  assert.equal(res.body.code, 'noslot');
});

void test('unknown Error -> 500 internal_error no leak', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  f.catch(new Error('secret db detail'), host);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.code, 'internal_error');
  const serialized = JSON.stringify(res.body);
  assert.ok(!serialized.includes('secret db detail'));
});

void test('requestId echoed in body', () => {
  const f = new HttpExceptionFilter();
  const { host, res } = makeHost();
  f.catch(new HttpException('bad_refs', 400), host);
  assert.equal(res.body.requestId, 'req-123');
});
