import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class RetentionService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async run(): Promise<{ ok: boolean; purged: Record<string, number> }> {
    const purged: Record<string, number> = {};
    // Purge old notifications (90 days)
    const r1 = await this.ds.query<[unknown, number]>(`DELETE FROM notifications WHERE created_at < NOW() - INTERVAL '90 days'`);
    purged.notifications = r1?.[1] ?? 0;
    return { ok: true, purged };
  }

  getPolicy() {
    return { notificationsDays: 90, idempotencyHours: 24, sessionsExpiredDays: 7, integrityReportsDays: 180, auditYears: 7 };
  }
}
