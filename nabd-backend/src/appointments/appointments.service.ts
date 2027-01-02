import { Injectable, ConflictException, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Repository } from 'typeorm';
import { Appointment, Patient, Doctor } from '../entities/clinical.entities';
import { Clinic, Specialty } from '../entities/catalog.entities';
import { UserRole } from '../entities/core.entities';
import { SettingsService } from '../settings/settings.service';
import { filterFields } from '../common/permissions';
import { isUniqueViolation } from '../common/db-errors';
import { forwardRef, Inject } from '@nestjs/common';
import { WaitlistService } from '../waitlist/waitlist.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { isValidDateStr, isValidTimeStr } from '../common/dates';
import { APPT_STATUSES, ApptStatus, canTransition, isKnownTransition } from './transitions';

export interface CreateAppointmentDto {
  doctorId: number;
  patientId?: number | null;
  date: string;
  time: string;
}

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(
    @InjectRepository(Appointment) private readonly repo: Repository<Appointment>,
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
    @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
    @InjectRepository(Specialty) private readonly specialties: Repository<Specialty>,
    @InjectDataSource() private readonly ds: DataSource,
    @Inject(forwardRef(() => WaitlistService)) private readonly waitlist: WaitlistService,
    private readonly realtime: RealtimeGateway,
    private readonly settings: SettingsService,
  ) {}

  async create(dto: CreateAppointmentDto) {
    const doctorId = Number(dto.doctorId);
    if (!Number.isInteger(doctorId) || doctorId <= 0) {
      throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'doctorId' }] });
    }
    if (!isValidDateStr(dto.date)) {
      throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'date' }] });
    }
    if (!isValidTimeStr(dto.time)) {
      throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'time' }] });
    }
    let patientId: number | null = null;
    if (dto.patientId !== undefined && dto.patientId !== null) {
      patientId = Number(dto.patientId);
      if (!Number.isInteger(patientId) || patientId <= 0) {
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'patientId' }] });
      }
      const patient = await this.patients.findOne({ where: { id: patientId } });
      if (!patient) throw new NotFoundException();
    }
    const doctor = await this.doctors.findOne({ where: { id: doctorId } });
    if (!doctor) throw new NotFoundException();
    // Whitelist writable fields: arrival/ticket/status/source are server-owned and
    // must never be injected by a staff create request.
    const appt = this.repo.create({
      doctorId,
      patientId,
      date: dto.date,
      time: dto.time,
      status: 'محجوز',
      active: true,
      version: 1,
      source: 'staff',
    });
    try {
      return await this.repo.save(appt);
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'slot_taken', message: 'slot taken' });
      throw e;
    }
  }

  async reschedule(id: number, date: string, time: string, version: number, role: UserRole, doctorId?: number | null) {
    if (!isValidDateStr(date)) {
      throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'date' }] });
    }
    if (!isValidTimeStr(time)) {
      throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'time' }] });
    }
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException();
    if (role === UserRole.DOCTOR && (!doctorId || current.doctorId !== doctorId)) {
      throw new NotFoundException();
    }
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
      const updated = (await this.repo.findOne({ where: { id } })) as Appointment;
      await this.waitlist.onSlotFreed(current);
      return updated;
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'slot_taken', message: 'slot taken' });
      throw e;
    }
  }

  async transition(id: number, status: string, role: UserRole, doctorId?: number | null) {
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException();
    if (role === UserRole.DOCTOR && (!doctorId || current.doctorId !== doctorId)) {
      throw new NotFoundException();
    }
    const from = current.status || 'محجوز';
    if (!isKnownTransition(from, status)) throw new BadRequestException('bad_transition');
    if (!canTransition(role, from, status)) throw new BadRequestException('forbidden_transition');
    if (status === 'تم الحضور' && current.source === 'online' && current.patientId) {
      const patient = await this.patients.findOne({ where: { id: current.patientId } });
      if (patient && patient.regStatus === 'incomplete') {
        throw new ConflictException({ code: 'patient_incomplete', message: 'patient incomplete', details: { patientId: patient.id } });
      }
    }

    let updated: Appointment;
    if (status === 'تم الحضور') {
      // Ticket allocation and the status update must share one transaction:
      // the advisory lock only serializes allocations that commit together.
      updated = await this.ds.transaction(async (m) => {
        await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ticket:' + current.date]);
        const repo = m.getRepository(Appointment);
        const locked = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!locked) throw new NotFoundException();
        if (locked.version !== current.version) {
          throw new ConflictException({ code: 'stale', current: locked });
        }
        const arrivedAt = locked.arrivedAt ?? new Date();
        let ticketNo = locked.ticketNo;
        if (ticketNo === null || ticketNo === undefined) {
          const row = await repo
            .createQueryBuilder('a')
            .select('COALESCE(MAX(a.ticketNo),0)', 'm')
            .where('a.date = :d', { d: locked.date })
            .getRawOne<{ m: string | number | null }>();
          ticketNo = Number(row?.m ?? 0) + 1;
        }
        const res = await repo
          .createQueryBuilder()
          .update(Appointment)
          .set({ status, arrivedAt, ticketNo, version: () => 'version + 1' })
          .where('id = :id AND version = :v', { id, v: locked.version })
          .execute();
        if (!res.affected) {
          const fresh = await repo.findOne({ where: { id } });
          throw new ConflictException({ code: 'stale', current: fresh ?? locked });
        }
        return (await repo.findOne({ where: { id } })) as Appointment;
      });
    } else {
      const version = current.version || 1;
      const res = await this.repo
        .createQueryBuilder()
        .update(Appointment)
        .set(status === 'ملغي' ? { status, active: false, version: () => 'version + 1' } : { status, version: () => 'version + 1' })
        .where('id = :id AND version = :v', { id, v: version })
        .execute();
      if (!res.affected) {
        const fresh = await this.repo.findOne({ where: { id } });
        throw new ConflictException({ code: 'stale', current: fresh ?? current });
      }
      updated = (await this.repo.findOne({ where: { id } })) as Appointment;
    }
    if (status === 'ملغي') {
      await this.waitlist.onSlotFreed(current);
    }
    if (status === 'تم الحضور' || status === 'ملغي') {
      this.realtime.broadcastToRoles([UserRole.ADMIN, UserRole.RECEPTION], 'queue:update', {
        doctorId: current.doctorId,
      });
    }
    return updated;
  }

  async findByRef(ref: string) {
    const normalized = (ref || '').toUpperCase();
    const appt = await this.repo.findOne({ where: { bookingRef: normalized } });
    if (!appt) return null;
    const patient = appt.patientId ? await this.patients.findOne({ where: { id: appt.patientId } }) : null;
    return {
      appointment: appt,
      patientName: patient?.name ?? null,
      patientMobile: patient?.mobile || patient?.phone || null,
      regStatus: patient?.regStatus ?? null,
    };
  }

  async get(id: number, role?: UserRole, doctorId?: number | null) {
    const a = await this.repo.findOne({ where: { id } });
    if (!a) throw new NotFoundException();
    if (role === UserRole.DOCTOR && (!doctorId || a.doctorId !== doctorId)) {
      throw new NotFoundException();
    }
    return a;
  }

  async slip(id: number, role: UserRole, doctorId: number | null) {
    const appt = await this.repo.findOne({ where: { id } });
    if (!appt) throw new NotFoundException();
    if (role === UserRole.DOCTOR) {
      if (!doctorId || appt.doctorId !== doctorId) {
        throw new NotFoundException();
      }
    }
    const doctor = appt.doctorId ? await this.doctors.findOne({ where: { id: appt.doctorId } }) : null;
    const specialty = doctor?.specialtyId ? await this.specialties.findOne({ where: { id: doctor.specialtyId } }) : null;
    const clinic = doctor?.clinicId ? await this.clinics.findOne({ where: { id: doctor.clinicId } }) : null;
    const patient = appt.patientId ? await this.patients.findOne({ where: { id: appt.patientId } }) : null;
    const brand = await this.settings.getBrand();
    return {
      clinic: { name: brand.name, logo: brand.logo },
      appointment: {
        id: appt.id,
        date: appt.date,
        time: appt.time,
        status: appt.status,
        bookingRef: appt.bookingRef,
        ticketNo: appt.ticketNo,
      },
      doctor: {
        name: doctor?.name ?? null,
        specialty: specialty?.name ?? null,
        clinic: clinic?.name ?? null,
      },
      patient: patient
        ? filterFields(
            'patient',
            role,
            (() => {
              const copy = { ...patient } as Record<string, unknown>;
              delete copy.mobileNorm;
              delete copy.nameNorm;
              return copy;
            })(),
          )
        : null,
    };
  }

  async list(filters: { status?: string; patientId?: number; doctorId?: number; limit?: number; source?: string; regStatus?: string }) {
    if (filters.status && !APPT_STATUSES.includes(filters.status as ApptStatus)) {
      throw new BadRequestException({ code: 'bad_status' });
    }
    if (filters.source && filters.source !== 'staff' && filters.source !== 'online') {
      throw new BadRequestException({ code: 'bad_source' });
    }
    if (filters.regStatus && filters.regStatus !== 'complete' && filters.regStatus !== 'incomplete') {
      throw new BadRequestException({ code: 'bad_reg_status' });
    }
    const qb = this.repo.createQueryBuilder('a');
    if (filters.status) qb.andWhere('a.status = :status', { status: filters.status });
    if (filters.patientId) qb.andWhere('a.patientId = :patientId', { patientId: filters.patientId });
    if (filters.doctorId) qb.andWhere('a.doctorId = :doctorId', { doctorId: filters.doctorId });
    if (filters.source) qb.andWhere('a.source = :source', { source: filters.source });
    if (filters.regStatus) {
      qb.leftJoin('patients', 'pt', 'pt.id = a.patientId');
      qb.andWhere('pt.reg_status = :rs', { rs: filters.regStatus });
    }
    qb.orderBy('a.date', 'ASC').addOrderBy('a.time', 'ASC').addOrderBy('a.id', 'ASC');
    qb.take(Math.min(filters.limit || 1000, 1000));
    return qb.getMany();
  }

  async listPaged(filters: {
    status?: string;
    patientId?: number;
    doctorId?: number;
    limit?: number | string;
    cursor?: string;
    source?: string;
    regStatus?: string;
  }): Promise<{ items: Appointment[]; nextCursor: string | null }> {
    if (filters.status && !APPT_STATUSES.includes(filters.status as ApptStatus)) {
      throw new BadRequestException({ code: 'bad_status' });
    }
    if (filters.source && filters.source !== 'staff' && filters.source !== 'online') {
      throw new BadRequestException({ code: 'bad_source' });
    }
    if (filters.regStatus && filters.regStatus !== 'complete' && filters.regStatus !== 'incomplete') {
      throw new BadRequestException({ code: 'bad_reg_status' });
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
    if (filters.source) qb.andWhere('a.source = :source', { source: filters.source });
    if (filters.regStatus) {
      qb.leftJoin('patients', 'pt', 'pt.id = a.patientId');
      qb.andWhere('pt.reg_status = :rs', { rs: filters.regStatus });
    }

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

  async patchMeta(id: number, body: Record<string, unknown>, role?: UserRole, doctorId?: number | null) {
    const appt = await this.repo.findOne({ where: { id } });
    if (!appt) throw new NotFoundException();
    if (role === UserRole.DOCTOR && appt.doctorId !== doctorId) throw new NotFoundException();
    const allowed = [
      'noShowAt',
      'autoNoShow',
      'callAt',
      'callResult',
      'callNote',
      'callBy',
      'callTries',
      'rebooked',
      'fromWait',
      'arrivedAt',
    ];
    const meta = { ...(appt.meta || {}) };
    for (const k of allowed) if (k in body) meta[k] = body[k];
    appt.meta = meta;
    if (typeof body.arrivedAt === 'string' && body.arrivedAt) appt.arrivedAt = new Date(body.arrivedAt);
    return this.repo.save(appt);
  }
}
