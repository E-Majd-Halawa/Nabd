import * as crypto from 'node:crypto';

const DEV_FALLBACK = 'nabd-dev-settings-key';
const VERSION = 'v1';

/**
 * Resolve the AES-256 key used to encrypt at-rest secrets (AI API key).
 * Production is fail-fast: SETTINGS_ENCRYPTION_KEY must be set (>= 32 chars).
 * Local/test runs fall back to a deterministic dev key so the app boots.
 */
export function resolveSettingsEncryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const raw = env.SETTINGS_ENCRYPTION_KEY;
  if (env.NODE_ENV === 'production') {
    if (!raw || raw.trim().length < 32) {
      throw new Error('SETTINGS_ENCRYPTION_KEY must be set to a strong value (>= 32 chars) in production');
    }
    return crypto.createHash('sha256').update(raw).digest();
  }
  return crypto
    .createHash('sha256')
    .update(raw && raw.trim() ? raw : DEV_FALLBACK)
    .digest();
}

/** AES-256-GCM. Output: v1:<iv b64>:<tag b64>:<ciphertext b64>. */
export function encryptSecret(plain: string, key: Buffer = resolveSettingsEncryptionKey()): string {
  if (typeof plain !== 'string' || plain.length === 0) throw new Error('cannot encrypt empty secret');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string, key: Buffer = resolveSettingsEncryptionKey()): string {
  const parts = typeof payload === 'string' ? payload.split(':') : [];
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('invalid encrypted payload');
  }
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const data = Buffer.from(parts[3], 'base64');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('invalid encrypted payload');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
