import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Medicine, MedBatch, StockMovement, AppSetting, Notification } from '../entities/ops.entities';
import { UserRole } from '../entities/core.entities';
import { today, addDays } from '../common/dates';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { Cron } from '@nestjs/schedule';
import { isSchedulerDisabled } from '../common/scheduler';

const EXPIRY_LOCK_KEY = 900002;

/**
 * Pharmacy expiry job (step 26).
 * - Expired batches (qty>0 AND expiry < today): one stock_movements(kind='expire'),
 *   batch.qty=0, medicines.stock recomputed. Batch row kept for history.
 * - Warning notifications to the pharmacist role for batches expiring within
 *   settings.pharmacy.expiryWarnDays, deduped per (batch, threshold).
 */
@Injectable()
export class ExpiryService {
  private readonly logger = new Logger(ExpiryService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(MedBatch) private readonly batches: Repository<MedBatch>,
    @InjectRepository(Medicine) private readonly medicines: Repository<Medicine>,
    @InjectRepository(Notification) private readonly notifs: Repository<Notification>,
    @InjectRepository(AppSetting) private readonly settings: Repository<AppSetting>,
    private readonly realtime: RealtimeGateway,
  ) {}

  async run(): Promise<{ skipped?: boolean; expired: number; warned: number }> {
    const result = await this.ds.transaction(async (manager) => {
      const lockRows = await manager.query<Array<{ ok: boolean }>>('SELECT pg_try_advisory_xact_lock($1) AS ok', [EXPIRY_LOCK_KEY]);
      if (!lockRows?.[0]?.ok) {
        return { skipped: true, expired: 0, warned: 0 };
      }

      const todayStr = today();
      const batchRepo = manager.getRepository(MedBatch);
      const medRepo = manager.getRepository(Medicine);
      const movRepo = manager.getRepository(StockMovement);
      const notifRepo = manager.getRepository(Notification);

      // expiryWarnDays from settings (default 90)
      const setting = await manager.getRepository(AppSetting).findOne({ where: { key: 'pharmacy' } });
      const warnDays = Number((setting?.value as { expiryWarnDays?: unknown } | null | undefined)?.expiryWarnDays) || 90;
      const warnUntil = addDays(todayStr, warnDays);

      // 1. expired batches -> zero out + movement
      const expiredBatches = await batchRepo
        .createQueryBuilder('b')
        .where('b.qty > 0 AND b.expiry < :today', { today: todayStr })
        .getMany();

      const affectedMedicines = new Set<number>();
      for (const b of expiredBatches) {
        const removed = b.qty;
        await movRepo.save(
          movRepo.create({ medicineId: b.medicineId, batchId: b.id, kind: 'expire', qty: removed, refId: b.id, userId: null }),
        );
        b.qty = 0;
        await batchRepo.save(b);
        affectedMedicines.add(b.medicineId);
      }
      for (const mid of affectedMedicines) {
        const sumRow = await manager.query<Array<{ s: string }>>(
          `SELECT COALESCE(SUM(qty),0)::text AS s FROM med_batches WHERE medicine_id = $1`,
          [mid],
        );
        const med = await medRepo.findOne({ where: { id: mid } });
        if (med) {
          med.stock = Number(sumRow?.[0]?.s ?? 0);
          await medRepo.save(med);
        }
      }

      // 2. warnings for batches expiring within warnDays (deduped per (batch, threshold))
      const soonBatches = await batchRepo
        .createQueryBuilder('b')
        .where('b.qty > 0 AND b.expiry >= :today AND b.expiry <= :until', { today: todayStr, until: warnUntil })
        .getMany();

      let warned = 0;
      for (const b of soonBatches) {
        const existing = await notifRepo
          .createQueryBuilder('n')
          .where("n.type = 'expiry_warning'")
          .andWhere("n.payload->>'batchId' = :bid", { bid: String(b.id) })
          .andWhere("n.payload->>'threshold' = :thr", { thr: String(warnDays) })
          .getOne();
        if (existing) continue;
        await notifRepo.save(
          notifRepo.create({
            type: 'expiry_warning',
            targetRole: UserRole.PHARMACIST,
            payload: { batchId: b.id, medicineId: b.medicineId, expiry: b.expiry, threshold: warnDays },
          }),
        );
        warned += 1;
      }

      return { skipped: false, expired: expiredBatches.length, warned };
    });

    if (result.skipped) return { skipped: true, expired: 0, warned: 0 };

    this.logger.log(`pharmacy.expiry.run expired=${result.expired} warned=${result.warned}`);

    // realtime after commit
    this.realtime.broadcastToRoles([UserRole.PHARMACIST, UserRole.ADMIN], 'pharmacy:expiry', {
      expired: result.expired,
      warned: result.warned,
    });

    return { expired: result.expired, warned: result.warned };
  }

  @Cron('30 0 * * *', { timeZone: process.env.TZ || 'Asia/Baghdad' })
  handleCron() {
    if (isSchedulerDisabled()) return;
    this.run().catch((e: unknown) => this.logger.error({ event: 'expiry_cron_failed', err: e }, 'expiry cron failed'));
  }
}
