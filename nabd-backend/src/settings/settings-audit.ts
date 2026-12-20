import { EntityManager } from 'typeorm';

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE';

function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower === 'hasapikey' || lower === 'has_api_key') return false;
  return (
    lower.includes('apikey') ||
    lower.includes('api_key') ||
    lower.includes('secret') ||
    lower.includes('password') ||
    lower.includes('token') ||
    lower.includes('encrypted')
  );
}

/** Recursively drop secret fields before anything is written to the audit log. */
export function sanitizeAuditValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => sanitizeAuditValue(v));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isSecretKey(k)) continue;
      out[k] = sanitizeAuditValue(v);
    }
    return out;
  }
  return value;
}

/** Persist an audit row inside the caller's transaction (never logs secrets). */
export async function writeSettingsAudit(
  manager: EntityManager,
  key: string,
  action: AuditAction,
  oldValue: unknown,
  newValue: unknown,
  userId: number,
): Promise<void> {
  const cleanOld = oldValue === null || oldValue === undefined ? null : JSON.stringify(sanitizeAuditValue(oldValue));
  const cleanNew = newValue === null || newValue === undefined ? null : JSON.stringify(sanitizeAuditValue(newValue));
  await manager.query(
    `INSERT INTO settings_audit_log ("key","old_value","new_value","user_id","action")
     VALUES ($1, $2::jsonb, $3::jsonb, $4, $5)`,
    [key, cleanOld, cleanNew, userId, action],
  );
}
