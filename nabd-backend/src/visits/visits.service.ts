import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Visit, VISIT_STATUS } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { Invoice } from '../entities/clinical.entities';
import { Appointment } from '../entities/clinical.entities';
import { isUniqueViolation } from '../common/db-errors';
import { RealtimeGateway } from '../realtime/realtime.gateway';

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
    if (role === UserRole.DOCTOR && doctorId && appt.doctorId !== doctorId) throw new NotFoundException();
    let saved: Visit;
    try {
      saved = await this.ds.transaction(async (m) => {
        const visitRepo = m.getRepository(Visit);
        const invRepo = m.getRepository(Invoice);
        const visit = visitRepo.create({
          apptId,
          patientId: appt.patientId,
          doctorId: doctorId ?? appt.doctorId,
          version: 1,
          status: VISIT_STATUS.RUNNING,
          startedAt: new Date(),
        });
        const s = await visitRepo.save(visit);
        const invoice = invRepo.create({ visitId: s.id, total: '0', version: 1 });
        await invRepo.save(invoice);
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
    if (role === UserRole.DOCTOR && doctorId && v.doctorId !== doctorId) throw new NotFoundException();
    return v;
  }

  async patch(id: number, dto: Partial<Visit>, role?: UserRole, doctorId?: number | null) {
    const v = await this.get(id, role, doctorId);
    const version = v.version || 1;
    // no public patch fields defined yet; accept version check only
    const res = await this.visits
      .createQueryBuilder()
      .update(Visit)
      .set({ version: () => 'version + 1' })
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
