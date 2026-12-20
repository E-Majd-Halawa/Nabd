import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { decryptSecret, encryptSecret, resolveSettingsEncryptionKey } from './secret-box';

const key = crypto.createHash('sha256').update('unit-test-settings-key').digest();

void test('secret-box: AES-256-GCM roundtrip and ciphertext hides plaintext', () => {
  const plain = 'sk-test-secret-value-123';
  const enc = encryptSecret(plain, key);
  assert.match(enc, /^v1:/);
  assert.equal(enc.includes(plain), false);
  assert.equal(enc.includes(Buffer.from(plain).toString('base64')), false);
  assert.equal(decryptSecret(enc, key), plain);
});

void test('secret-box: random IV makes encryptions differ', () => {
  const a = encryptSecret('same secret', key);
  const b = encryptSecret('same secret', key);
  assert.notEqual(a, b);
  assert.equal(decryptSecret(a, key), 'same secret');
  assert.equal(decryptSecret(b, key), 'same secret');
});

void test('secret-box: tampered ciphertext or wrong key fails authentication', () => {
  const enc = encryptSecret('secret value', key);
  const parts = enc.split(':');
  const tampered = [parts[0], parts[1], parts[2], Buffer.from('different').toString('base64')].join(':');
  assert.throws(() => decryptSecret(tampered, key));
  const otherKey = crypto.createHash('sha256').update('other-key').digest();
  assert.throws(() => decryptSecret(enc, otherKey));
  assert.throws(() => decryptSecret('not-a-valid-payload', key));
});

void test('secret-box: refuses empty plaintext and empty/invalid payload', () => {
  assert.throws(() => encryptSecret('', key));
  assert.throws(() => decryptSecret('', key));
  assert.throws(() => encryptSecret('x', Buffer.alloc(16)));
});

void test('resolveSettingsEncryptionKey: production requires a strong configured key', () => {
  assert.throws(() => resolveSettingsEncryptionKey({ NODE_ENV: 'production' }), /SETTINGS_ENCRYPTION_KEY/);
  assert.throws(
    () => resolveSettingsEncryptionKey({ NODE_ENV: 'production', SETTINGS_ENCRYPTION_KEY: 'short' }),
    /SETTINGS_ENCRYPTION_KEY/,
  );
  const strong = '0123456789abcdef0123456789abcdef';
  const k1 = resolveSettingsEncryptionKey({ NODE_ENV: 'production', SETTINGS_ENCRYPTION_KEY: strong });
  const k2 = resolveSettingsEncryptionKey({ NODE_ENV: 'production', SETTINGS_ENCRYPTION_KEY: strong });
  assert.equal(k1.length, 32);
  assert.deepEqual(k1, k2);
});

void test('resolveSettingsEncryptionKey: non-production falls back to deterministic dev key', () => {
  const a = resolveSettingsEncryptionKey({ NODE_ENV: 'test' });
  const b = resolveSettingsEncryptionKey({ NODE_ENV: 'development' });
  assert.equal(a.length, 32);
  assert.deepEqual(a, b);
  const custom = resolveSettingsEncryptionKey({ NODE_ENV: 'test', SETTINGS_ENCRYPTION_KEY: 'custom-value' });
  assert.notDeepEqual(a, custom);
});
