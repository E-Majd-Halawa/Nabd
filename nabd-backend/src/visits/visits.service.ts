import { BadRequestException, Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Visit, VISIT_STATUS } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { Invoice } from '../entities/clinical.entities';
import { Appointment } from '../entities/clinical.entities';
import { AppSetting } from '../entities/ops.entities';
import { Service } from '../entities/catalog.entities';
import { isUniqueViolation } from '../common/db-errors';
import { isValidDateStr } from '../common/dates';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { parseVisitPatch, toVisitPatchSet } from './dto';

export interface VisitListFilters {
  apptId?: string;
  patientId?: string;
  doctorId?: string;
  status?: string;
  date?: string;
  limit?: string;
}

@Injectable()
export class VisitsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Visit) private readonly visits: Repository<Visit>,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(
    filters: VisitListFilters,
    role?: UserRole,
    doctorId?: number | null,
  ): Promise<{ items: Array<Visit & { date: string | null }>; total: number; limit: number }> {
    const parseId = (raw: string | undefined, field: string): number | undefined => {
      if (raw === undefined || raw === '') return undefined;
      const value = Number(raw);
      if (!Number.isInteger(value) || value <= 0) {
        throw new BadRequestException({ code: 'validation_failed', field });
      }
      return value;
    };
    const apptId = parseId(filters.apptId, 'apptId');
    const patientId = parseId(filters.patientId, 'patientId');
    const requestedDoctorId = parseId(filters.doctorId, 'doctorId');
    if (filters.status && !Object.values(VISIT_STATUS).includes(filters.status as (typeof VISIT_STATUS)[keyof typeof VISIT_STATUS])) {
      throw new BadRequestException({ code: 'validation_failed', field: 'status' });
    }
    if (filters.date && !isValidDateStr(filters.date)) {
      throw new BadRequestException({ code: 'validation_failed', field: 'date' });
    }
    const rawLimit = Number(filters.limit);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 500;

    const scopedDoctorId = role === UserRole.DOCTOR ? (doctorId ?? -1) : null;
    const qb = this.visits
      .createQueryBuilder('v')
      .leftJoin(Appointment, 'appt', 'appt.id = v.apptId')
      .addSelect("to_char(appt.date, 'YYYY-MM-DD')", 'visit_date');
    if (scopedDoctorId !== null) qb.andWhere('v.doctorId = :did', { did: scopedDoctorId });
    else if (requestedDoctorId) qb.andWhere('v.doctorId = :rdid', { rdid: requestedDoctorId });
    if (apptId) qb.andWhere('v.apptId = :apptId', { apptId });
    if (patientId) qb.andWhere('v.patientId = :patientId', { patientId });
    if (filters.status) qb.andWhere('v.status = :status', { status: filters.status });
    if (filters.date) qb.andWhere('appt.date = :date', { date: filters.date });

    const total = await qb.getCount();
    const { entities, raw } = await qb.orderBy('v.id', 'DESC').take(limit).getRawAndEntities<{ visit_date: string | null }>();
    const items = entities.map((row, i) => ({
      ...row,
      date: raw[i]?.visit_date ?? null,
    }));
    return { items, total, limit };
  }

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
        const doctorRow = await m.query<Array<{ clinic_id: number | null }>>(`SELECT clinic_id FROM doctors WHERE id=$1`, [s.doctorId]);
        const invoice = invRepo.create({
          visitId: s.id,
          patientId: appt.patientId,
          doctorId: s.doctorId,
          clinicId: doctorRow[0]?.clinic_id ?? null,
          apptId,
          isAuto: true,
          situation: 'مفتوحة',
          total: fee.toFixed(2),
          version: 1,
        });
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
    const metaKeys = ['followNotified', 'followSkip', 'followBooked'];
    const raw = (dto ?? {}) as Record<string, unknown>;
    if (metaKeys.some((k) => k in raw) && !('version' in raw)) {
      const meta = { ...(v.meta || {}) };
      for (const k of metaKeys) if (k in raw) meta[k] = raw[k];
      v.meta = meta;
      v.version = (v.version || 1) + 1;
      return this.visits.save(v);
    }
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
