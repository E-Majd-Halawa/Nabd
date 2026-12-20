import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { isPrivateOrReservedIp, validateAiBaseUrl } from './url-guard';

function assertRejected(raw: unknown) {
  assert.throws(
    () => validateAiBaseUrl(raw),
    (err: unknown) =>
      err instanceof HttpException &&
      err.getStatus() === 400 &&
      (err.getResponse() as { code?: string }).code === 'invalid_ai_base_url',
    `expected rejection for ${String(raw)}`,
  );
}

void test('validateAiBaseUrl: accepts public https base URLs and normalizes slashes', () => {
  assert.equal(validateAiBaseUrl('https://api.openai.com/v1'), 'https://api.openai.com/v1');
  assert.equal(validateAiBaseUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1');
  assert.equal(validateAiBaseUrl('https://api.openai.com'), 'https://api.openai.com');
  assert.equal(validateAiBaseUrl('  HTTPS://API.OpenAI.COM/v1  '), 'https://api.openai.com/v1');
  assert.equal(validateAiBaseUrl('https://8.8.8.8/v1'), 'https://8.8.8.8/v1');
  assert.doesNotThrow(() => validateAiBaseUrl('https://[2606:4700:4700::1111]/v1'));
});

void test('validateAiBaseUrl: rejects non-https/malformed/credentials/query/hash/control chars', () => {
  for (const raw of [
    undefined,
    null,
    123,
    '',
    '   ',
    'not a url',
    'http://api.openai.com/v1',
    'ftp://api.openai.com/v1',
    'https://user:pass@api.openai.com/v1',
    'https://api.openai.com/v1?x=1',
    'https://api.openai.com/v1#frag',
    'https://api.openai.com/v1\n/v2',
    `https://api.openai.com/${'a'.repeat(260)}`,
  ]) {
    assertRejected(raw);
  }
});

void test('validateAiBaseUrl: rejects localhost/internal hostnames', () => {
  for (const raw of [
    'https://localhost/v1',
    'https://localhost./v1',
    'https://api.localhost/v1',
    'https://clinic.local/v1',
    'https://metadata.google.internal/v1',
    'https://printer.lan/v1',
    'https://clinic.home.arpa/v1',
    'https://intranet/v1',
    'https://api.openai.com.local/v1',
  ]) {
    assertRejected(raw);
  }
});

void test('validateAiBaseUrl: rejects private/loopback/link-local/reserved IPv4 forms', () => {
  for (const raw of [
    'https://127.0.0.1/v1',
    'https://127.1/v1',
    'https://0.0.0.0/v1',
    'https://10.0.0.1/v1',
    'https://172.16.0.1/v1',
    'https://192.168.1.1/v1',
    'https://169.254.169.254/latest/meta-data',
    'https://100.64.0.1/v1',
    'https://224.0.0.1/v1',
    'https://255.255.255.255/v1',
    'https://2130706433/v1',
    'https://0x7f000001/v1',
    'https://0177.0.0.1/v1',
  ]) {
    assertRejected(raw);
  }
});

void test('validateAiBaseUrl: rejects private/loopback/link-local IPv6 forms', () => {
  for (const raw of [
    'https://[::1]/v1',
    'https://[::]/v1',
    'https://[fc00::1]/v1',
    'https://[fd12:3456::1]/v1',
    'https://[fe80::1]/v1',
    'https://[::ffff:127.0.0.1]/v1',
    'https://[::ffff:10.0.0.1]/v1',
    'https://[::ffff:169.254.169.254]/v1',
  ]) {
    assertRejected(raw);
  }
});

void test('isPrivateOrReservedIp: classifies public vs private ranges', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(isPrivateOrReservedIp(ip), false, ip);
  }
  for (const ip of [
    '127.0.0.1',
    '10.0.0.1',
    '172.31.255.255',
    '192.168.0.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    '::',
    'fc00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    'not-an-ip',
  ]) {
    assert.equal(isPrivateOrReservedIp(ip), true, ip);
  }
});
