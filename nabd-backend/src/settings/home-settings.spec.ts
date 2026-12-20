import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { cleanPlainText, escapeHtml } from '../common/html';
import { validateImageDataUrl } from './validation';
import { sanitizeAuditValue } from './settings-audit';

function assertHttpError(fn: () => void, code: string) {
  assert.throws(
    fn,
    (err: unknown) =>
      err instanceof HttpException &&
      err.getStatus() === 400 &&
      (err.getResponse() as { code?: string }).code === code,
  );
}

void test('escapeHtml: escapes HTML metacharacters', () => {
  assert.equal(
    escapeHtml(`<script>alert("x") & 'y'</script>`),
    '&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;',
  );
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

void test('cleanPlainText: strips control chars and normalizes whitespace', () => {
  assert.equal(cleanPlainText('  hello \u0000 world \n '), 'hello world');
  assert.equal(cleanPlainText('line1\nline2', { multiline: true }), 'line1\nline2');
  assert.equal(cleanPlainText('line1\nline2'), 'line1 line2');
  assert.equal(cleanPlainText(123), '');
});

void test('validateImageDataUrl: accepts valid base64 png and empty values', () => {
  const png = `data:image/png;base64,${Buffer.from('png-bytes').toString('base64')}`;
  assert.doesNotThrow(() => validateImageDataUrl(png));
  assert.doesNotThrow(() => validateImageDataUrl(''));
  assert.doesNotThrow(() => validateImageDataUrl(null));
});

void test('validateImageDataUrl: rejects svg, malformed base64, non-string and oversize', () => {
  assertHttpError(() => validateImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), 'invalid_logo');
  assertHttpError(() => validateImageDataUrl('data:text/plain;base64,aGk='), 'invalid_logo');
  assertHttpError(() => validateImageDataUrl('not-a-data-url'), 'invalid_logo');
  assertHttpError(() => validateImageDataUrl(123), 'invalid_logo');
  const oversize = `data:image/png;base64,${Buffer.alloc(513 * 1024, 1).toString('base64')}`;
  assertHttpError(() => validateImageDataUrl(oversize), 'invalid_logo');
  assertHttpError(() => validateImageDataUrl('data:image/jpeg;base64,', 'invalid_certificate'), 'invalid_certificate');
});

void test('sanitizeAuditValue: recursively removes secret fields but keeps hasApiKey flags', () => {
  const clean = sanitizeAuditValue({
    aiEnabled: true,
    aiBaseUrl: 'https://api.openai.com/v1',
    hasApiKey: true,
    apiKey: 'sk-plain',
    aiApiKey: 'sk-plain',
    aiApiKeyEnc: 'v1:iv:tag:cipher',
    api_key: 'sk-plain',
    nested: {
      apiKey: 'sk-plain',
      secret: 's',
      password: 'p',
      token: 't',
      encryptedKey: 'enc',
      has_api_key: false,
      keep: 'ok',
    },
    list: [{ apiKey: 'sk-plain', value: 1 }],
  }) as Record<string, unknown>;

  assert.deepEqual(clean, {
    aiEnabled: true,
    aiBaseUrl: 'https://api.openai.com/v1',
    hasApiKey: true,
    nested: { has_api_key: false, keep: 'ok' },
    list: [{ value: 1 }],
  });
  assert.equal(JSON.stringify(clean).includes('sk-plain'), false);
  assert.equal(JSON.stringify(clean).includes('v1:iv'), false);
});
