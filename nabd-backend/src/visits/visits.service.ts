import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Visit, VISIT_STATUS } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { Invoice } from '../entities/clinical.entities';
import { Appointment } from '../entities/clinical.entities';
import { AppSetting } from '../entities/ops.entities';
import { Service } from '../entities/catalog.entities';
import { isUniqueViolation } from '../common/db-errors';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { parseVisitPatch, toVisitPatchSet } from './dto';

@Injectable()
export class VisitsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Visit) private readonly visits: Repository<Visit>,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    private readonly realtime: RealtimeGateway,
  ) {}

  async start(apptId: number, role?: UserRole, doctorId?: number | null) {
    const appt = await this.appts.findOne({ where: { id: apptId } });
    if (!appt) throw new NotFoundException();
    if (role === UserRole.DOCTOR && (!doctorId || appt.doctorId !== doctorId)) throw new NotFoundException();
    let saved: Visit;
    try {
      saved = await this.ds.transaction(async (m) => {
        const visitRepo = m.getRepository(Visit);
        const invRepo = m.getRepository(Invoice);
        const billing = await m.getRepository(AppSetting).findOne({ where: { key: 'billing' } });
        const rawId = (billing?.value as { visitServiceId?: unknown } | null | undefined)?.visitServiceId;
        const visitServiceId = Number(rawId);
        if (!Number.isInteger(visitServiceId) || visitServiceId <= 0) {
          throw new ConflictException({
            code: 'visit_service_not_configured',
            message: 'visit service not configured',
          });
        }
        const visitService = await m.getRepository(Service).findOne({ where: { id: visitServiceId } });
        if (!visitService) {
          throw new ConflictException({
            code: 'visit_service_not_configured',
            message: 'visit service not configured',
          });
        }
        const fee = Math.round(Number(visitService.price) * 100) / 100;
        const visit = visitRepo.create({
          apptId,
          patientId: appt.patientId,
          doctorId: doctorId ?? appt.doctorId,
          version: 1,
          status: VISIT_STATUS.RUNNING,
          startedAt: new Date(),
        });
        const s = await visitRepo.save(visit);
        const invoice = invRepo.create({ visitId: s.id, total: fee.toFixed(2), version: 1 });
        await invRepo.save(invoice);
        // track the visit fee as an auto line (src='visit') so rebuildAutoLines (step 23)
        // can recompute the invoice when medicines are dispensed.
        await m.query(
          `INSERT INTO invoice_lines (invoice_id, src, description, qty, price, total)
           VALUES ($1, 'visit', $2, 1, $3, $4)`,
          [invoice.id, 'كشف', fee.toFixed(2), fee.toFixed(2)],
        );
        await m.query(`UPDATE invoices SET "sum" = $1, "net" = $1 WHERE id = $2`, [fee.toFixed(2), invoice.id]);
        return s;
      });
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'visit_exists', message: 'visit exists' });
      throw e;
    }
    this.realtime.broadcastToRoles([UserRole.ADMIN, UserRole.RECEPTION], 'queue:update', { doctorId: saved.doctorId });
    // also set appointment? no
    return saved;
  }

  async get(id: number, role?: UserRole, doctorId?: number | null) {
    const v = await this.visits.findOne({ where: { id } });
    if (!v) throw new NotFoundException();
    if (role === UserRole.DOCTOR && (!doctorId || v.doctorId !== doctorId)) throw new NotFoundException();
    return v;
  }

  async patch(id: number, dto: unknown, role?: UserRole, doctorId?: number | null) {
    const v = await this.get(id, role, doctorId);
    const patch = parseVisitPatch(dto);
    const version = patch.version ?? v.version ?? 1;
    const set = toVisitPatchSet(patch);
    const res = await this.visits
      .createQueryBuilder()
      .update(Visit)
      .set({ ...set, version: () => 'version + 1' })
      .where('id = :id AND version = :v', { id, v: version })
      .execute();
    if (!res.affected) {
      const fresh = await this.visits.findOne({ where: { id } });
      throw new ConflictException({ code: 'stale', current: fresh ?? v });
    }
    return (await this.visits.findOne({ where: { id } })) as Visit;
  }

  async finish(id: number, role?: UserRole, doctorId?: number | null) {
    const v = await this.get(id, role, doctorId);
    const version = v.version || 1;
    const res = await this.visits
      .createQueryBuilder()
      .update(Visit)
      .set({ status: VISIT_STATUS.DONE, finishedAt: new Date(), version: () => 'version + 1' })
      .where('id = :id AND version = :v', { id, v: version })
      .execute();
    if (!res.affected) {
      const fresh = await this.visits.findOne({ where: { id } });
      throw new ConflictException({ code: 'stale', current: fresh ?? v });
    }
    const updated = (await this.visits.findOne({ where: { id } })) as Visit;
    this.realtime.broadcastToRoles([UserRole.ADMIN, UserRole.RECEPTION], 'queue:update', { doctorId: updated.doctorId });
    return updated;
  }

  async reopen(id: number, role?: UserRole, doctorId?: number | null) {
    const v = await this.get(id, role, doctorId);
    const version = v.version || 1;
    const res = await this.visits
      .createQueryBuilder()
      .update(Visit)
      .set({ status: VISIT_STATUS.RUNNING, finishedAt: null, version: () => 'version + 1' })
      .where('id = :id AND version = :v', { id, v: version })
      .execute();
    if (!res.affected) {
      const fresh = await this.visits.findOne({ where: { id } });
      throw new ConflictException({ code: 'stale', current: fresh ?? v });
    }
    const updated = (await this.visits.findOne({ where: { id } })) as Visit;
    this.realtime.broadcastToRoles([UserRole.ADMIN, UserRole.RECEPTION], 'queue:update', { doctorId: updated.doctorId });
    return updated;
  }
}
