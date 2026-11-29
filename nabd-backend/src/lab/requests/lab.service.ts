import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { LabRequest, LabRequestItem, Visit } from '../../entities/clinical.entities';
import { LabTest } from '../catalog/labtest.entity';
import { InvoicesService } from '../../billing/invoices.service';
import { Notification } from '../../entities/ops.entities';
import { UserRole } from '../../entities/core.entities';
import { AuthedUser } from '../../common/request.types';
import { today } from '../../common/dates';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class LabRequestsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(LabRequest) private readonly repo: Repository<LabRequest>,
    @InjectRepository(Notification) private readonly notifs: Repository<Notification>,
    private readonly invoices: InvoicesService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async create(visitId: number, body: { priority?: string; clinical?: string; tests?: unknown }, user: AuthedUser) {
    const priority = body?.priority === 'مستعجل' ? 'مستعجل' : 'عادي';
    const clinical = typeof body?.clinical === 'string' ? body.clinical.trim() : null;
    if (clinical && clinical.length > 1000) throw new BadRequestException({ code: 'validation_failed' });

    const rawTests = body?.tests;
    if (!Array.isArray(rawTests) || rawTests.length < 1 || rawTests.length > 40)
      throw new BadRequestException({ code: 'validation_failed' });
    const testIds: number[] = [];
    const seen = new Set<number>();
    for (const t of rawTests) {
      if (typeof t !== 'object' || t === null) throw new BadRequestException({ code: 'validation_failed' });
      const id = Number((t as { testId?: unknown }).testId);
      if (!Number.isInteger(id) || id <= 0) throw new BadRequestException({ code: 'validation_failed' });
      if (seen.has(id)) throw new BadRequestException({ code: 'validation_failed' });
      seen.add(id);
      testIds.push(id);
    }

    const visit = await this.ds.getRepository(Visit).findOne({ where: { id: visitId } });
    if (!visit) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && visit.doctorId !== user.doctorId) throw new NotFoundException();
    if (visit.status !== 'جارٍ') throw new ConflictException({ code: 'visit_closed' });
    if (!visit.patientId) throw new NotFoundException();

    const found = await this.ds.getRepository(LabTest).find({ where: testIds.map((id) => ({ id })) as never });
    const byId = new Map(found.map((t) => [t.id, t]));
    for (const id of testIds) {
      const t = byId.get(id);
      if (!t) throw new BadRequestException({ code: 'validation_failed' });
      if (!t.active) throw new BadRequestException({ code: 'validation_failed' });
    }

    const items: LabRequestItem[] = testIds.map((id) => {
      const t = byId.get(id)!;
      return {
        testId: t.id,
        name: t.name,
        unit: t.unit,
        low: t.low,
        high: t.high,
        kind: t.kind,
        price: t.price,
      };
    });

    const saved = await this.ds.transaction(async (manager) => {
      const reqRepo = manager.getRepository(LabRequest);
      const created = await reqRepo.save(
        reqRepo.create({
          visitId: visit.id,
          patientId: visit.patientId!,
          doctorId: visit.doctorId ?? user.doctorId ?? 0,
          date: today(),
          priority,
          clinical: clinical || null,
          status: 'جديد',
          items,
          version: 1,
        }),
      );

      // rebuild lab lines across ALL non-cancelled lab requests of the visit
      const allReqs = await reqRepo.find({ where: { visitId: visit.id } });
      const nonCancelled = allReqs.filter((r) => r.status !== 'ملغي');
      const lines = nonCancelled.flatMap((r) =>
        r.items.map((it) => ({
          description: it.name,
          qty: 1,
          price: it.price,
          total: it.price,
        })),
      );
      await this.invoices.rebuildAutoLines(manager, visit.id, 'lab', lines);

      await this.notifs.save(
        this.notifs.create({
          type: 'lab_new',
          targetRole: UserRole.LAB,
          payload: { requestId: created.id, visitId: visit.id, patientId: visit.patientId, tests: items.length, priority },
        }),
      );

      return created;
    });

    this.realtime.broadcastUpsert('lab_requests', {
      id: saved.id,
      visitId: saved.visitId,
      patientId: saved.patientId,
      doctorId: saved.doctorId,
      date: saved.date,
      priority: saved.priority,
      status: saved.status,
      items: saved.items,
      createdAt: saved.createdAt,
    });
    this.realtime.broadcastToRoles([UserRole.LAB, UserRole.ADMIN], 'lab:new', { requestId: saved.id, visitId: saved.visitId });

    return saved;
  }
}
