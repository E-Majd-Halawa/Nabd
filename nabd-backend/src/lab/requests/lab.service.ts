import { Injectable, BadRequestException, ConflictException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { computeLabFlag, normalizeNumberInput } from '../flagging';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { LabRequest, LabRequestItem, Visit, Patient, Doctor } from '../../entities/clinical.entities';
import { filterFields } from '../../common/permissions';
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

  private clinicAge(birth: string | null): number | null {
    if (!birth) return null;
    const b = new Date(birth + 'T00:00:00Z');
    const t = new Date(today() + 'T00:00:00Z');
    let age = t.getUTCFullYear() - b.getUTCFullYear();
    const m = t.getUTCMonth() - b.getUTCMonth();
    if (m < 0 || (m === 0 && t.getUTCDate() < b.getUTCDate())) age -= 1;
    return age >= 0 ? age : null;
  }

  async listQueue(status?: string, priority?: string, cursor?: string, limit?: string) {
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const allowedStatuses = ['جديد', 'قيد التنفيذ', 'مكتمل', 'ملغى'];
    let statuses: string[];
    if (status === 'all') statuses = allowedStatuses;
    else if (status) {
      if (!allowedStatuses.includes(status)) throw new BadRequestException({ code: 'bad_status' });
      statuses = [status];
    } else statuses = ['جديد', 'قيد التنفيذ'];
    if (priority && !['عادي', 'مستعجل'].includes(priority)) throw new BadRequestException({ code: 'bad_priority' });

    const params: unknown[] = [statuses];
    let where = `lr.status = ANY($1::text[])`;
    if (priority) {
      params.push(priority);
      where += ` AND lr.priority = $${params.length}`;
    }

    if (cursor) {
      let c: { rank: number; createdAt: string; id: number };
      try {
        const raw = Buffer.from(cursor, 'base64url').toString('utf8');
        c = JSON.parse(raw) as { rank: number; createdAt: string; id: number };
        if (typeof c.rank !== 'number' || typeof c.createdAt !== 'string' || typeof c.id !== 'number') throw new Error('bad');
      } catch {
        throw new BadRequestException({ code: 'bad_cursor' });
      }
      params.push(c.rank);
      const rankParam = params.length;
      params.push(c.createdAt);
      const createdParam = params.length;
      params.push(c.id);
      const idParam = params.length;
      where += ` AND (
        (CASE WHEN lr.priority='مستعجل' THEN 0 ELSE 1 END > $${rankParam})
        OR ((CASE WHEN lr.priority='مستعجل' THEN 0 ELSE 1 END = $${rankParam}) AND lr.created_at::text > $${createdParam})
        OR ((CASE WHEN lr.priority='مستعجل' THEN 0 ELSE 1 END = $${rankParam}) AND lr.created_at::text = $${createdParam} AND lr.id > $${idParam})
      )`;
    }

    params.push(lim + 1);
    const limitIdx = params.length;

    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT lr.*,
              pat.name AS patient_name, pat.birth AS patient_birth, pat.gender AS patient_gender,
              d.name AS doctor_name,
              lr.created_at::text AS created_at_text
         FROM lab_requests lr
         LEFT JOIN patients pat ON pat.id = lr.patient_id
         LEFT JOIN doctors d ON d.id = lr.doctor_id
        WHERE ${where}
        ORDER BY (CASE WHEN lr.priority='مستعجل' THEN 0 ELSE 1 END) ASC, lr.created_at ASC, lr.id ASC
        LIMIT $${limitIdx}`,
      params,
    );

    const hasMore = rows.length > lim;
    const pageRows = hasMore ? rows.slice(0, lim) : rows;
    const items = pageRows.map((r) => this.shapeQueueItem(r));
    const lastRow = hasMore ? pageRows[pageRows.length - 1] : rows[rows.length - 1];
    const nextCursor =
      hasMore && lastRow
        ? Buffer.from(
            JSON.stringify({
              rank: lastRow.priority === 'مستعجل' ? 0 : 1,
              createdAt: lastRow.created_at_text,
              id: lastRow.id,
            }),
          ).toString('base64url')
        : null;
    return { items, nextCursor };
  }

  private shapeQueueItem(r: Record<string, unknown>) {
    return {
      id: r.id,
      visitId: r.visit_id,
      date: r.date,
      status: r.status,
      priority: r.priority,
      clinical: r.clinical,
      doctorName: r.doctor_name ?? null,
      patient: {
        name: r.patient_name ?? null,
        age: this.clinicAge(r.patient_birth as string | null),
        gender: r.patient_gender ?? null,
      },
      items: ((r.items as Array<Record<string, unknown>>) || []).map((it) => ({
        name: it.name,
        unit: it.unit,
        kind: it.kind,
      })),
    };
  }

  async detail(id: number, user: AuthedUser) {
    const req = await this.repo.findOne({ where: { id } });
    if (!req) throw new NotFoundException();
    const visit = await this.ds.getRepository(Visit).findOne({ where: { id: req.visitId } });
    const patient = req.patientId ? await this.ds.getRepository(Patient).findOne({ where: { id: req.patientId } }) : null;
    const doctor = req.doctorId ? await this.ds.getRepository(Doctor).findOne({ where: { id: req.doctorId } }) : null;

    const filteredVisit = visit ? filterFields('visit', user.role, visit) : null;
    const filteredPatient = patient ? filterFields('patient', user.role, patient) : null;

    return {
      ...req,
      doctorName: doctor?.name ?? null,
      patient: filteredPatient
        ? {
            ...filteredPatient,
            age: this.clinicAge(patient?.birth ?? null),
          }
        : null,
      visit: filteredVisit,
    };
  }

  async listForVisit(visitId: number, user: AuthedUser) {
    const visit = await this.ds.getRepository(Visit).findOne({ where: { id: visitId } });
    if (!visit) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && visit.doctorId !== user.doctorId) throw new NotFoundException();
    return this.repo.find({ where: { visitId }, order: { createdAt: 'ASC', id: 'ASC' } });
  }

  async receive(id: number, user?: AuthedUser) {
    if (user && user.role !== UserRole.LAB) throw new ForbiddenException();
    const req = await this.repo.findOne({ where: { id } });
    if (!req) throw new NotFoundException();
    if (req.status !== 'جديد') throw new ConflictException({ code: 'invalid_transition' });

    const saved = await this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(LabRequest);
      req.status = 'قيد التنفيذ';
      req.version = (req.version || 1) + 1;
      return repo.save(req);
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
    return saved;
  }

  async cancel(id: number, reason: string | undefined, user: AuthedUser) {
    const req = await this.repo.findOne({ where: { id } });
    if (!req) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && req.doctorId !== user.doctorId) throw new NotFoundException();
    if (req.status === 'ملغى' || req.status === 'مكتمل') throw new ConflictException({ code: 'invalid_transition' });
    if (req.status !== 'جديد' && req.status !== 'قيد التنفيذ') throw new ConflictException({ code: 'invalid_transition' });

    const saved = await this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(LabRequest);
      req.status = 'ملغى';
      req.version = (req.version || 1) + 1;
      const updated = await repo.save(req);

      const allReqs = await repo.find({ where: { visitId: req.visitId } });
      const nonCancelled = allReqs.filter((r) => r.status !== 'ملغى');
      const lines = nonCancelled.flatMap((r) =>
        r.items.map((it) => ({
          description: it.name,
          qty: 1,
          price: it.price,
          total: it.price,
        })),
      );
      await this.invoices.rebuildAutoLines(manager, req.visitId, 'lab', lines);
      return updated;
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
    return saved;
  }

  async results(id: number, body: { items?: unknown; version?: unknown; reason?: unknown }, user: AuthedUser) {
    const req = await this.repo.findOne({ where: { id } });
    if (!req) throw new NotFoundException();

    if (req.status === 'مكتمل') {
      if (user.role !== UserRole.ADMIN) throw new ForbiddenException();
    } else if (req.status === 'ملغى') {
      throw new ConflictException({ code: 'invalid_transition' });
    } else {
      if (user.role !== UserRole.LAB) throw new ForbiddenException();
    }

    const version = Number(body?.version);
    if (Number.isFinite(version) && version !== req.version) {
      throw new ConflictException({ code: 'stale', current: req.version });
    }

    // Amendment of a completed request (admin with lab.override only)
    if (req.status === 'مكتمل') {
      if (user.role !== UserRole.ADMIN) throw new ForbiddenException();
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (reason.length < 10 || reason.length > 300) throw new BadRequestException({ code: 'validation_failed' });

      const rawItemsAmend = body?.items;
      if (!Array.isArray(rawItemsAmend)) throw new BadRequestException({ code: 'validation_failed' });

      const byTestId = new Map(req.items.map((it) => [it.testId, it]));
      const updatedMap = new Map(req.items.map((it) => [it.testId, { ...it }]));
      const changes: Array<{ testId: number; from: string | null; to: string | null; flagFrom: string; flagTo: string }> = [];
      let anyChange = false;

      for (const entry of rawItemsAmend) {
        if (typeof entry !== 'object' || entry === null) throw new BadRequestException({ code: 'validation_failed' });
        const testId = Number((entry as { testId?: unknown }).testId);
        if (!Number.isInteger(testId) || !byTestId.has(testId)) throw new BadRequestException({ code: 'validation_failed' });
        const resultRaw = (entry as { result?: unknown }).result;
        const result =
          typeof resultRaw === 'string'
            ? resultRaw.trim()
            : resultRaw === null || resultRaw === undefined
              ? ''
              : typeof resultRaw === 'number' || typeof resultRaw === 'boolean'
                ? String(resultRaw).trim()
                : (() => {
                    throw new BadRequestException({ code: 'validation_failed' });
                  })();
        if (result === '') throw new BadRequestException({ code: 'validation_failed' });
        const item = byTestId.get(testId)!;
        if (item.kind === 'number' && normalizeNumberInput(result) === null) throw new BadRequestException({ code: 'validation_failed' });
        if (item.kind === 'text' && result.length > 500) throw new BadRequestException({ code: 'validation_failed' });
        const updated = updatedMap.get(testId)!;
        const oldResult = typeof item.result === 'string' ? item.result : null;
        const oldFlag = item.flag || '';
        const newFlag = computeLabFlag(item.kind, result, item.low, item.high);
        if (oldResult !== result || oldFlag !== newFlag) anyChange = true;
        changes.push({ testId, from: oldResult, to: result, flagFrom: oldFlag, flagTo: newFlag });
        updated.result = result;
        updated.flag = newFlag;
      }

      if (!anyChange) throw new BadRequestException({ code: 'no_changes' });

      const { writeAudit } = await import('../../audit/audit');
      const saved = await this.ds.transaction(async (manager) => {
        const repo = manager.getRepository(LabRequest);
        req.items = req.items.map((it) => {
          const u = updatedMap.get(it.testId);
          return u ? { ...it, result: u.result, flag: u.flag } : it;
        });
        req.version = (req.version || 1) + 1;
        req.amendedAt = new Date();
        req.amendedBy = user.id;
        req.amendCount = (req.amendCount || 0) + 1;
        const savedReq = await repo.save(req);
        await writeAudit(manager, 'lab.amend', { requestId: req.id, reason, changes });
        return savedReq;
      });

      // notification after commit
      this.notifs
        .save(
          this.notifs.create({
            type: 'lab_amended',
            targetRole: UserRole.DOCTOR,
            payload: { requestId: saved.id, visitId: saved.visitId, reason },
          }),
        )
        .catch(() => undefined);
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
      this.realtime.broadcastToRoles([UserRole.DOCTOR, UserRole.ADMIN, UserRole.LAB], 'lab:amended', {
        requestId: saved.id,
        visitId: saved.visitId,
      });
      return saved;
    }

    if (req.status === 'ملغى') throw new ConflictException({ code: 'invalid_transition' });
    if (user.role !== UserRole.LAB) throw new ForbiddenException();

    const rawItems = body?.items;
    if (!Array.isArray(rawItems)) throw new BadRequestException({ code: 'validation_failed' });

    const byTestId = new Map(req.items.map((it) => [it.testId, it]));
    for (const entry of rawItems) {
      if (typeof entry !== 'object' || entry === null) throw new BadRequestException({ code: 'validation_failed' });
      const testId = Number((entry as { testId?: unknown }).testId);
      if (!Number.isInteger(testId) || !byTestId.has(testId)) throw new BadRequestException({ code: 'validation_failed' });
      const resultRaw = (entry as { result?: unknown }).result;
      const result =
        typeof resultRaw === 'string'
          ? resultRaw.trim()
          : resultRaw === null || resultRaw === undefined
            ? ''
            : typeof resultRaw === 'number' || typeof resultRaw === 'boolean'
              ? String(resultRaw).trim()
              : (() => {
                  throw new BadRequestException({ code: 'validation_failed' });
                })();
      const item = byTestId.get(testId)!;
      if (item.kind === 'number' && result !== '') {
        if (normalizeNumberInput(result) === null) throw new BadRequestException({ code: 'validation_failed' });
      }
      if (item.kind === 'text' && result !== '' && result.length > 500) throw new BadRequestException({ code: 'validation_failed' });
      item.result = result === '' ? undefined : result;
      item.flag = computeLabFlag(item.kind, result === '' ? null : result, item.low, item.high);
    }

    const saved = await this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(LabRequest);
      req.items = req.items.map((it) => byTestId.get(it.testId) || it);
      req.version = (req.version || 1) + 1;
      return repo.save(req);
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
    return saved;
  }

  async report(id: number, user: AuthedUser) {
    const req = await this.repo.findOne({ where: { id } });
    if (!req) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && req.doctorId !== user.doctorId) throw new NotFoundException();
    if (req.status !== 'مكتمل') throw new ConflictException({ code: 'lab_not_approved' });

    const patient = req.patientId ? await this.ds.getRepository(Patient).findOne({ where: { id: req.patientId } }) : null;
    const doctor = req.doctorId ? await this.ds.getRepository(Doctor).findOne({ where: { id: req.doctorId } }) : null;

    let doneByName: string | number | null = req.doneBy;
    if (req.doneBy) {
      const u = await this.ds.query<Array<{ username: string }>>(`SELECT username FROM users WHERE id = $1`, [req.doneBy]);
      if (u?.[0]?.username) doneByName = u[0].username;
    }

    const brandRows = await this.ds.query<Array<{ value: Record<string, unknown> }>>(`SELECT value FROM app_settings WHERE key = 'brand'`);
    const brand = brandRows?.[0]?.value ?? {};

    let patientOut: Record<string, unknown> | null = null;
    if (patient) {
      if (user.role === UserRole.LAB) {
        patientOut = { name: patient.name, birth: patient.birth, gender: patient.gender };
      } else if (user.role === UserRole.DOCTOR) {
        patientOut = { name: patient.name, birth: patient.birth, gender: patient.gender };
      } else {
        patientOut = filterFields('patient', user.role, patient);
      }
    }

    // eslint-disable-next-line no-console
    console.log(`lab.report.view requestId=${req.id} by=${user.id}`);

    return {
      brand,
      patient: patientOut,
      doctorName: doctor?.name ?? null,
      requestedAt: req.createdAt,
      doneAt: req.doneAt,
      doneBy: doneByName,
      amended: (req.amendCount || 0) > 0,
      amendedAt: req.amendedAt,
      priority: req.priority,
      items: req.items.map((it) => ({
        name: it.name,
        unit: it.unit,
        result: it.result ?? null,
        low: it.low,
        high: it.high,
        flag: it.flag ?? '',
      })),
    };
  }

  async approve(id: number, body: { version?: unknown }, user: AuthedUser) {
    if (user.role !== UserRole.LAB) throw new ForbiddenException();
    const req = await this.repo.findOne({ where: { id } });
    if (!req) throw new NotFoundException();
    if (req.status === 'ملغى' || req.status === 'مكتمل') throw new ConflictException({ code: 'invalid_transition' });
    if (req.status !== 'قيد التنفيذ') throw new ConflictException({ code: 'invalid_transition' });

    const version = Number(body?.version);
    if (Number.isFinite(version) && version !== req.version) {
      throw new ConflictException({ code: 'stale', current: req.version });
    }

    // completeness check
    for (const it of req.items) {
      const res = typeof it.result === 'string' ? it.result.trim() : '';
      if (res === '') throw new BadRequestException({ code: 'results_incomplete' });
      if (it.kind === 'number') {
        if (normalizeNumberInput(res) === null) throw new BadRequestException({ code: 'results_incomplete' });
      }
      if (it.kind === 'text' && res.length > 500) throw new BadRequestException({ code: 'results_incomplete' });
      it.flag = computeLabFlag(it.kind, res, it.low, it.high);
      it.result = res;
    }

    const saved = await this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(LabRequest);
      req.status = 'مكتمل';
      req.version = (req.version || 1) + 1;
      req.doneAt = new Date();
      req.doneBy = user.id;
      await manager.getRepository(Notification).save(
        manager.getRepository(Notification).create({
          type: 'lab_done',
          targetRole: UserRole.DOCTOR,
          payload: { requestId: req.id, visitId: req.visitId, patientId: req.patientId },
        }),
      );
      return repo.save(req);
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
    this.realtime.broadcastToRoles([UserRole.DOCTOR, UserRole.ADMIN, UserRole.LAB], 'lab:done', {
      requestId: saved.id,
      visitId: saved.visitId,
    });
    return saved;
  }

  async listPanel(user: AuthedUser) {
    const where = user.role === UserRole.DOCTOR && user.doctorId ? { doctorId: user.doctorId } : {};
    return this.repo.find({ where, order: { id: 'ASC' }, take: 1000 });
  }
  async patchPanel(id: number, body: Record<string, unknown>, user: AuthedUser) {
    const req = await this.repo.findOne({ where: { id } });
    if (!req) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && req.doctorId !== user.doctorId) throw new NotFoundException();
    if (body.seen !== undefined) req.seen = body.seen === true;
    if (body.payWarn !== undefined) req.payWarn = typeof body.payWarn === 'string' ? body.payWarn.slice(0, 32) : null;
    if (body.receivedAt !== undefined && !req.receivedAt) req.receivedAt = new Date();
    req.version = (req.version || 1) + 1;
    return this.repo.save(req);
  }
}
