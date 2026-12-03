import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Appointment, Visit } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { today } from '../common/dates';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { Cron } from '@nestjs/schedule';
import { isSchedulerDisabled } from '../common/scheduler';
import { forwardRef, Inject } from '@nestjs/common';
import { WaitlistService } from '../waitlist/waitlist.service';

const NO_SHOW_LOCK_KEY = 900001;

@Injectable()
export class NoShowService {
  private readonly logger = new Logger(NoShowService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    @InjectRepository(Visit) private readonly visits: Repository<Visit>,
    private readonly realtime: RealtimeGateway,
    @Inject(forwardRef(() => WaitlistService)) private readonly waitlist: WaitlistService,
  ) {}

  async run(_now?: Date): Promise<{ skipped?: boolean; changed: number; ids: number[] }> {
    const result = await this.ds.transaction(async (m) => {
      const lockRows = await m.query<Array<{ ok: boolean }>>('SELECT pg_try_advisory_xact_lock($1) AS ok', [NO_SHOW_LOCK_KEY]);
      if (!lockRows?.[0]?.ok) {
        return { skipped: true, changed: 0, ids: [] as number[] };
      }
      const todayStr = today();
      const repo = m.getRepository(Appointment);
      const candidates = await repo
        .createQueryBuilder('a')
        .where(`a.status = :s AND a.date < :today`, { s: 'محجوز', today: todayStr })
        .andWhere('NOT EXISTS (SELECT 1 FROM visits v WHERE v.appt_id = a.id)')
        .getMany();
      const ids: number[] = [];
      const freed: Appointment[] = [];
      for (const a of candidates) {
        const r = await repo
          .createQueryBuilder()
          .update(Appointment)
          .set({ status: 'لم يحضر', active: false, version: () => 'version + 1' })
          .where('id = :id AND version = :v', { id: a.id, v: a.version })
          .execute();
        if (r.affected) {
          ids.push(a.id);
          freed.push(a);
        }
      }
      return { skipped: false, changed: ids.length, ids, freed };
    });

    if (result.skipped) return { skipped: true, changed: 0, ids: [] };

    for (const a of (result as { freed?: Appointment[] }).freed || []) {
      await this.waitlist.onSlotFreed(a);
    }

    for (const id of result.ids) {
      const row = await this.appts.findOne({ where: { id } });
      if (row) {
        this.realtime.broadcastToRoles([UserRole.ADMIN, UserRole.RECEPTION, UserRole.DOCTOR], 'doc:upsert', {
          tbl: 'appointments',
          doc: row,
        });
      }
    }
    return { changed: result.changed, ids: result.ids };
  }

  @Cron('10 0 * * *', { timeZone: process.env.TZ || 'Asia/Baghdad' })
  handleCron() {
    if (isSchedulerDisabled()) return;
    this.run().catch((e: unknown) => this.logger.error({ event: 'no_show_cron_failed', err: e }, 'no-show cron failed'));
  }
}
