import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { textOf } from '../common/text';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, FindOptionsWhere } from 'typeorm';
import { WaitlistEntry, Notification } from '../entities/ops.entities';
import { Patient, Doctor, Appointment } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { SlotsService } from '../appointments/slots.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class WaitlistService {
  constructor(
    @InjectRepository(WaitlistEntry) private readonly repo: Repository<WaitlistEntry>,
    @InjectRepository(Notification) private readonly notifs: Repository<Notification>,
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly slots: SlotsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(status?: string) {
    const where: FindOptionsWhere<WaitlistEntry> = {};
    if (status) where.status = status;
    return this.repo.find({ where, order: { createdAt: 'ASC' } });
  }

  async create(raw: Record<string, unknown>, userId: number) {
    const dto: Partial<WaitlistEntry> = {
      patientId: Number(raw.patientId ?? raw.patient),
      doctorId: (raw.doctorId ?? raw.doctor) ? Number(raw.doctorId ?? raw.doctor) : null,
      specialtyId: (raw.specialtyId ?? raw.specialty) ? Number(raw.specialtyId ?? raw.specialty) : null,
      dateFrom: textOf(raw.dateFrom ?? raw.from ?? ''),
      dateTo: textOf(raw.dateTo ?? raw.to ?? ''),
      period: typeof raw.period === 'string' ? raw.period : null,
      pref: typeof raw.pref === 'string' ? raw.pref.slice(0, 64) : '',
      urgent: raw.urgent === true,
      note: typeof raw.note === 'string' ? raw.note : '',
    };
    // validate patient
    const patient = await this.patients.findOne({ where: { id: dto.patientId } });
    if (!patient) throw new BadRequestException('patient_not_found');
    if (dto.doctorId) {
      const doc = await this.doctors.findOne({ where: { id: dto.doctorId } });
      if (!doc) throw new BadRequestException('doctor_not_found');
    }
    if (dto.dateFrom && dto.dateTo && dto.dateFrom > dto.dateTo) throw new BadRequestException('bad_range');
    // duplicate active
    const existing = await this.repo
      .createQueryBuilder('w')
      .where('w.patientId = :pid AND w.status IN (:...st)', { pid: dto.patientId, st: ['waiting', 'notified'] })
      .andWhere('w.dateFrom <= :to AND w.dateTo >= :from', { from: dto.dateFrom, to: dto.dateTo })
      .andWhere(dto.doctorId ? 'w.doctorId = :did OR w.doctorId IS NULL' : '1=1', { did: dto.doctorId })
      .getMany();
    if (existing.length) throw new ConflictException({ code: 'waitlist_duplicate', message: 'waitlist duplicate' });

    const entry = this.repo.create({ ...dto, createdBy: userId, status: 'waiting' });
    return this.repo.save(entry);
  }

  async update(id: number, raw: Record<string, unknown>) {
    const statusMap: Record<string, string> = { منتظر: 'waiting', 'تم الحجز': 'booked', ملغي: 'cancelled' };
    const dto: Partial<WaitlistEntry> = {
      status: typeof raw.status === 'string' ? (statusMap[raw.status] ?? raw.status) : undefined,
      note: typeof raw.note === 'string' ? raw.note : undefined,
      dateFrom: typeof (raw.dateFrom ?? raw.from) === 'string' ? String(raw.dateFrom ?? raw.from) : undefined,
      dateTo: typeof (raw.dateTo ?? raw.to) === 'string' ? String(raw.dateTo ?? raw.to) : undefined,
      period: typeof raw.period === 'string' ? raw.period : undefined,
      pref: typeof raw.pref === 'string' ? raw.pref.slice(0, 64) : undefined,
      urgent: typeof raw.urgent === 'boolean' ? raw.urgent : undefined,
      bookedApptId: raw.bookedAppt !== undefined ? (raw.bookedAppt === null ? null : Number(raw.bookedAppt)) : undefined,
    };
    const e = await this.repo.findOne({ where: { id } });
    if (!e) throw new NotFoundException();
    // status transitions
    if (dto.status !== undefined) {
      const allowed: Record<string, string[]> = {
        waiting: ['cancelled', 'booked'],
        booked: ['waiting', 'cancelled'],
        notified: ['waiting', 'booked', 'cancelled'],
      };
      if (!allowed[e.status]?.includes(dto.status)) {
        throw new BadRequestException('bad_transition');
      }
    }
    if (dto.note !== undefined) e.note = dto.note;
    if (dto.dateFrom !== undefined) e.dateFrom = dto.dateFrom;
    if (dto.dateTo !== undefined) e.dateTo = dto.dateTo;
    if (dto.period !== undefined) e.period = dto.period;
    if (dto.pref !== undefined) e.pref = dto.pref;
    if (dto.urgent !== undefined) e.urgent = dto.urgent;
    if (dto.bookedApptId !== undefined) e.bookedApptId = dto.bookedApptId;
    if (dto.status !== undefined) e.status = dto.status;
    if (dto.dateFrom !== undefined) e.dateFrom = dto.dateFrom;
    if (dto.dateTo !== undefined) e.dateTo = dto.dateTo;
    if (e.dateFrom > e.dateTo) throw new BadRequestException('bad_range');
    return this.repo.save(e);
  }

  async remove(id: number) {
    const e = await this.repo.findOne({ where: { id } });
    if (!e) throw new NotFoundException();
    if (e.status !== 'waiting') throw new BadRequestException('not_waiting');
    await this.repo.remove(e);
    return { ok: true };
  }

  // Hook: slot freed
  async onSlotFreed(freedAppt: Appointment) {
    // find first matching waiting entry
    const entries = await this.repo.find({ where: { status: 'waiting' }, order: { createdAt: 'ASC' } });
    const slotTime = freedAppt.time;
    const slotHour = parseInt(slotTime, 10);
    const period = slotHour < 12 ? 'morning' : 'evening';
    for (const w of entries) {
      if (w.doctorId && w.doctorId !== freedAppt.doctorId) continue;
      if (freedAppt.date < w.dateFrom || freedAppt.date > w.dateTo) continue;
      if (w.period && w.period !== period) continue;
      const valid = await this.slots.isValidSlot(freedAppt.doctorId, freedAppt.date, slotTime);
      if (!valid) continue;
      // notify this entry
      w.status = 'notified';
      w.notifiedAppointmentSlot = { doctorId: freedAppt.doctorId, date: freedAppt.date, time: slotTime };
      await this.repo.save(w);
      const notif = this.notifs.create({
        type: 'waitlist_match',
        targetRole: 'reception',
        payload: { entryId: w.id, slot: w.notifiedAppointmentSlot },
      });
      await this.notifs.save(notif);
      this.realtime.broadcastToRoles([UserRole.RECEPTION], 'waitlist:match', { entryId: w.id, slot: w.notifiedAppointmentSlot });
      // Actually reception is role string; use UserRole.RECEPTION
      break;
    }
  }
}
