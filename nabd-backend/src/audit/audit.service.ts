import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class AuditService {
  constructor(private readonly ds: DataSource) {}

  async log(action: string, meta: Record<string, unknown>): Promise<void> {
    await this.ds.query(`INSERT INTO audit_log (action, meta) VALUES ($1, $2::jsonb)`, [action, JSON.stringify(meta)]);
  }
}
