import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class AuditService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async log(action: string, meta: Record<string, unknown>): Promise<void> {
    await this.ds.query(`INSERT INTO audit_log (action, meta) VALUES ($1, $2::jsonb)`, [action, JSON.stringify(meta)]);
  }

  async list(opts: {
    userId?: number;
    action?: string;
    entity?: string;
    entityId?: number;
    from?: string;
    to?: string;
    limit?: number;
    cursor?: string;
  }) {
    const limit = Math.min(Math.max(opts.limit || 50, 1), 200);
    const params: unknown[] = [];
    let where = '1=1';
    if (opts.userId) {
      params.push(opts.userId);
      where += ` AND (meta->>'userId')::int = $${params.length}`;
    }
    if (opts.action) {
      params.push(opts.action);
      where += ` AND action = $${params.length}`;
    }
    if (opts.entity) {
      params.push(opts.entity);
      where += ` AND (meta->>'entity') = $${params.length}`;
    }
    if (opts.entityId) {
      params.push(opts.entityId);
      where += ` AND (meta->>'entityId')::int = $${params.length}`;
    }
    if (opts.from) {
      params.push(opts.from);
      where += ` AND created_at >= $${params.length}::timestamp`;
    }
    if (opts.to) {
      params.push(opts.to);
      where += ` AND created_at <= $${params.length}::timestamp`;
    }
    params.push(limit + 1);
    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT * FROM audit_log WHERE ${where} ORDER BY id DESC LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    return { items, nextCursor: null };
  }
}
