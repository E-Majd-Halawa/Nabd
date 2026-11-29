import { EntityManager } from 'typeorm';

export async function writeAudit(manager: EntityManager, action: string, meta: Record<string, unknown>): Promise<void> {
  await manager.query(`INSERT INTO audit_log (action, meta) VALUES ($1, $2::jsonb)`, [action, JSON.stringify(meta)]);
}
