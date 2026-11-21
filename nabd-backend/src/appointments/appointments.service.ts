import { Injectable, ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { Appointment } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { isUniqueViolation } from '../common/db-errors';

export const APPT_STATUSES = ['محجوز', 'تم الحضور', 'ملغي', 'لم يحضر'] as const;
export type ApptStatus = (typeof APPT_STATUSES)[number];

const TRANSITIONS: Record<string, string[]> = {
  محجوز: ['تم الحضور', 'ملغي', 'لم يحضر'],
  'تم الحضور': [],
  ملغي: [],
  'لم يحضر': ['محجوز'],
};

@Injectable()
export class AppointmentsService {
  constructor(@InjectRepository(Appointment) private readonly repo: Repository<Appointment>) {}

  async create(dto: Partial<Appointment>) {
    const appt = this.repo.create({ ...dto, status: dto.status || 'محجوز', active: true, version: 1 });
    try {
      return await this.repo.save(appt);
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'slot_taken', message: 'slot taken' });
      throw e;
    }
  }

  async reschedule(id: number, date: string, time: string, version: number, _role: UserRole) {
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException();
    if (current.version !== version) {
      throw new ConflictException({ code: 'stale', current });
    }
    try {
      const res = await this.repo
        .createQueryBuilder()
        .update(Appointment)
        .set({ date, time, version: () => 'version + 1' })
        .where('id = :id AND version = :v', { id, v: version })
        .execute();
      if (!res.affected) {
        const fresh = await this.repo.findOne({ where: { id } });
        throw new ConflictException({ code: 'stale', current: fresh ?? current });
      }
      return (await this.repo.findOne({ where: { id } })) as Appointment;
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'slot_taken', message: 'slot taken' });
      throw e;
    }
  }

  async transition(id: number, status: string, role: UserRole) {
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException();
    const allowed = TRANSITIONS[current.status || 'محجوز'] || [];
    if (!allowed.includes(status)) throw new BadRequestException('bad_transition');
    if (role === UserRole.DOCTOR && status !== 'تم الحضور') {
      throw new BadRequestException('forbidden_transition');
    }
    const version = current.version || 1;
    const res = await this.repo
      .createQueryBuilder()
      .update(Appointment)
      .set({ status, version: () => 'version + 1' })
      .where('id = :id AND version = :v', { id, v: version })
      .execute();
    if (!res.affected) {
      const fresh = await this.repo.findOne({ where: { id } });
      throw new ConflictException({ code: 'stale', current: fresh ?? current });
    }
    return (await this.repo.findOne({ where: { id } })) as Appointment;
  }

  async get(id: number) {
    const a = await this.repo.findOne({ where: { id } });
    if (!a) throw new NotFoundException();
    return a;
  }

  async list(filters: { status?: string; patientId?: number; doctorId?: number; limit?: number }) {
    if (filters.status && !APPT_STATUSES.includes(filters.status as ApptStatus)) {
      throw new BadRequestException({ code: 'bad_status' });
    }
    const where: FindOptionsWhere<Appointment> = {};
    if (filters.status) where.status = filters.status;
    if (filters.patientId) where.patientId = filters.patientId;
    if (filters.doctorId) where.doctorId = filters.doctorId;
    const take = Math.min(filters.limit || 1000, 1000);
    return this.repo.find({ where, take, order: { date: 'ASC', time: 'ASC', id: 'ASC' } });
  }

  async listPaged(filters: {
    status?: string;
    patientId?: number;
    doctorId?: number;
    limit?: number | string;
    cursor?: string;
  }): Promise<{ items: Appointment[]; nextCursor: string | null }> {
    if (filters.status && !APPT_STATUSES.includes(filters.status as ApptStatus)) {
      throw new BadRequestException({ code: 'bad_status' });
    }

    let cursor: { d: string; t: string; i: number } | null = null;
    if (filters.cursor) {
      try {
        const raw = Buffer.from(filters.cursor, 'base64url').toString('utf8');
        const parsed = JSON.parse(raw) as { d?: unknown; t?: unknown; i?: unknown };
        if (
          typeof parsed.d !== 'string' ||
          typeof parsed.t !== 'string' ||
          typeof parsed.i !== 'number' ||
          !Number.isInteger(parsed.i) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(parsed.d) ||
          !/^\d{2}:\d{2}$/.test(parsed.t)
        ) {
          throw new Error('bad cursor');
        }
        cursor = { d: parsed.d, t: parsed.t, i: parsed.i };
      } catch {
        throw new BadRequestException({ code: 'bad_cursor' });
      }
    }

    const requested = Number(filters.limit);
    const limit = Math.min(Math.max(Number.isFinite(requested) && requested > 0 ? requested : 100, 1), 500);

    const qb = this.repo.createQueryBuilder('a');
    if (filters.status) qb.andWhere('a.status = :status', { status: filters.status });
    if (filters.patientId) qb.andWhere('a.patientId = :patientId', { patientId: filters.patientId });
    if (filters.doctorId) qb.andWhere('a.doctorId = :doctorId', { doctorId: filters.doctorId });

    if (cursor) {
      qb.andWhere('(a.date, a.time, a.id) > (:d, :t, :i)', {
        d: cursor.d,
        t: cursor.t,
        i: cursor.i,
      });
    }

    qb.orderBy('a.date', 'ASC').addOrderBy('a.time', 'ASC').addOrderBy('a.id', 'ASC');
    qb.take(limit + 1);

    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.length ? items[items.length - 1] : null;
    const nextCursor =
      hasMore && last ? Buffer.from(JSON.stringify({ d: last.date, t: last.time, i: last.id })).toString('base64url') : null;

    return { items, nextCursor };
  }
}
