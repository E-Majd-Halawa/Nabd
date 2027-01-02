import { Injectable, HttpException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, FindOptionsWhere } from 'typeorm';
import { Doctor } from '../entities/clinical.entities';
import { Patient } from '../entities/clinical.entities';
import { Appointment } from '../entities/clinical.entities';
import { Clinic, Specialty, Service } from '../entities/catalog.entities';
import { isUniqueViolation } from '../common/db-errors';
import { norm, normPhone } from '../common/text';
import { addDays, isFriday, isValidDateStr, isValidTimeStr, nowMinutes, today } from '../common/dates';
import { SettingsService } from '../settings/settings.service';
import { SlotsService } from '../appointments/slots.service';

export interface BookingInput {
  name: string;
  phone?: string;
  mobile?: string;
  doctorId?: number;
  date?: string;
  time?: string;
  deptAr?: string;
  doctorAr?: string;
  period?: string;
  note?: string;
  consent?: boolean;
}

export interface BookingLookupInput {
  ref?: string | number;
  phone?: string;
  mobile?: string;
}

interface SlotCandidate {
  doctor: Doctor;
  date: string;
  time: string;
}

const SEARCH_DAYS = 14;
const MAX_ACTIVE = 3;
const MAX_SLOT_ATTEMPTS = 20;

@Injectable()
export class BookingService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
    @InjectRepository(Specialty) private readonly specialties: Repository<Specialty>,
    @InjectRepository(Service) private readonly services: Repository<Service>,
    private readonly settings: SettingsService,
    private readonly slots: SlotsService,
  ) {}

  /**
   * Public site payload: real active clinics, specialties, doctors, services and
   * clinic hours. Mirrors the legacy `GET /api/public/doctors` shape consumed by
   * the site, with clinics included so a doctor's department is unambiguous.
   */
  async listDoctors() {
    const [doctors, clinics, specialties, services, brand, site] = await Promise.all([
      this.doctors.find({ where: { active: true }, take: 100, order: { id: 'ASC' } }),
      this.clinics.find({ where: { active: true }, take: 200, order: { id: 'ASC' } }),
      this.specialties.find({ take: 200, order: { id: 'ASC' } }),
      this.services.find({ where: { active: true, showOnSite: true }, take: 200, order: { id: 'ASC' } }),
      this.settings.getBrand(),
      // Unified source: ClinicSetting (Home admin) controls public hours/contact.
      this.settings.getSiteSummary(),
    ]);
    const specialtyNames = new Map(specialties.map((s) => [s.id, s.name]));
    const clinicNames = new Map(clinics.map((c) => [c.id, c.name]));
    // The site's departments are specialties; when a deployment only defines
    // clinics, derive the department list from those real rows (no mock data).
    const departments = specialties.length
      ? specialties.map((s) => ({ id: s.id, name: s.name, nameEn: s.nameEn }))
      : clinics.map((c) => ({ id: c.id, name: c.name, nameEn: '' }));

    return {
      ok: true,
      site: {
        name: brand.name,
        phone: site.phone,
        hours: site.hours,
        hoursEn: site.hoursEn,
        open: site.open,
        close: site.close,
      },
      clinics: clinics.map((c) => ({ id: c.id, name: c.name })),
      specialties: departments,
      services: services.map((s) => ({
        id: s.id,
        name: s.name,
        nameEn: s.nameEn,
        desc: s.desc,
        descEn: s.descEn,
        price: s.price,
        icon: s.icon,
        specialty: s.specialtyId === null ? '' : (specialtyNames.get(s.specialtyId) ?? ''),
      })),
      doctors: doctors.map((d) => {
        const specialty = d.specialtyId === null ? '' : (specialtyNames.get(d.specialtyId) ?? '');
        const clinic = d.clinicId === null ? '' : (clinicNames.get(d.clinicId) ?? '');
        return {
          id: d.id,
          name: d.name,
          nameEn: '',
          // A doctor linked only to a clinic still needs a department label.
          specialty: specialty || clinic,
          specialtyId: d.specialtyId,
          clinic,
          clinicId: d.clinicId,
          bio: '',
          bioEn: '',
          photo: '',
          active: d.active,
        };
      }),
    };
  }

  async book(dto: BookingInput) {
    const name = typeof dto.name === 'string' ? dto.name.trim() : '';
    if (name.length < 2 || name.length > 120) {
      throw new HttpException({ ok: false, error: 'name' }, 422);
    }
    if (dto.consent !== true) {
      throw new HttpException({ ok: false, error: 'consent' }, 422);
    }
    const rawPhone = dto.phone ?? dto.mobile;
    const phone = typeof rawPhone === 'string' ? rawPhone.trim() : '';
    if (phone.length < 7 || phone.length > 32) {
      throw new HttpException({ ok: false, error: 'phone' }, 422);
    }

    const doctorId = Number(dto.doctorId);
    if (Number.isInteger(doctorId) && doctorId > 0) {
      if (!isValidDateStr(dto.date)) {
        throw new HttpException({ ok: false, error: 'noslot' }, 409);
      }
      if (!isValidTimeStr(dto.time)) {
        throw new HttpException({ ok: false, error: 'noslot' }, 409);
      }
      if (!(await this.slots.isValidSlot(doctorId, dto.date, dto.time))) {
        throw new HttpException({ ok: false, error: 'noslot' }, 409);
      }
      return this.createCanonical(name, phone, doctorId, dto.date, dto.time, dto.note);
    }

    // Public site request: doctor/department names + morning/evening preference.
    return this.createFromRequest(name, phone, dto);
  }

  private async createCanonical(name: string, phone: string, doctorId: number, date: string, time: string, note?: string) {
    try {
      const { saved, doctor, clinicName } = await this.persist(name, phone, doctorId, date, time, note);
      return this.success(saved, doctor, clinicName);
    } catch (e: unknown) {
      if (e instanceof HttpException) throw e;
      if (isUniqueViolation(e)) throw new HttpException({ ok: false, error: 'noslot' }, 409);
      throw e;
    }
  }

  private async createFromRequest(name: string, phone: string, dto: BookingInput) {
    const all = await this.doctors.find({ where: { active: true }, take: 100, order: { id: 'ASC' } });
    if (!all.length) throw new HttpException({ ok: false, error: 'nodoctor' }, 409);

    const requestedDate = isValidDateStr(dto.date) && dto.date >= today() ? dto.date : today();
    const evening = dto.period === 'evening';
    const preferred = await this.preferredDoctors(dto, all);
    const pools: Doctor[][] = preferred.length ? [preferred] : [];
    if (!preferred.length || preferred.length !== all.length) pools.push(all);

    const tried = new Set<string>();
    for (let attempt = 0; attempt < MAX_SLOT_ATTEMPTS; attempt += 1) {
      let slot: SlotCandidate | null = null;
      for (const pool of pools) {
        slot = await this.findSlot(pool, requestedDate, evening, tried);
        if (slot) break;
      }
      if (!slot) break;
      tried.add(`${slot.doctor.id}|${slot.date}|${slot.time}`);
      try {
        const { saved, doctor, clinicName } = await this.persist(name, phone, slot.doctor.id, slot.date, slot.time, dto.note);
        return this.success(saved, doctor, clinicName);
      } catch (e: unknown) {
        if (e instanceof HttpException) throw e;
        // The slot was taken between the read and the insert: try the next one.
        if (isUniqueViolation(e)) continue;
        throw e;
      }
    }
    throw new HttpException({ ok: false, error: 'noslot' }, 409);
  }

  private async preferredDoctors(dto: BookingInput, all: Doctor[]): Promise<Doctor[]> {
    const wanted = norm(dto.doctorAr).trim();
    if (wanted) {
      const exact = all.filter((d) => norm(d.name).trim() === wanted);
      if (exact.length) return exact;
      const loose = all.filter((d) => {
        const name = norm(d.name).trim();
        return name.includes(wanted) || wanted.includes(name);
      });
      if (loose.length) return loose;
    }

    // The site sends the department name. Accept either a real clinic name or a
    // real specialty name, so the legacy site contract keeps working.
    const department = norm(dto.deptAr).trim();
    if (department) {
      const clinics = await this.clinics.find({ where: { active: true }, take: 200 });
      const clinic = this.findByName(clinics, department);
      if (clinic) {
        const byClinic = all.filter((d) => d.clinicId === clinic.id);
        if (byClinic.length) return byClinic;
      }

      const specialties = await this.specialties.find({ take: 200 });
      const specialty = this.findByName(specialties, department);
      if (specialty) {
        const bySpecialty = all.filter((d) => d.specialtyId === specialty.id);
        if (bySpecialty.length) return bySpecialty;
      }
    }
    return [];
  }

  private findByName<T extends { name: string }>(rows: T[], wanted: string): T | undefined {
    return (
      rows.find((row) => norm(row.name).trim() === wanted) ??
      rows.find((row) => {
        const name = norm(row.name).trim();
        return name.includes(wanted) || wanted.includes(name);
      })
    );
  }

  private async findSlot(pool: Doctor[], startDate: string, evening: boolean, tried: Set<string>): Promise<SlotCandidate | null> {
    const currentDate = today();
    const currentMinutes = nowMinutes();
    for (let i = 0; i < SEARCH_DAYS; i += 1) {
      const date = addDays(startDate, i);
      if (isFriday(date)) continue;
      for (const doctor of pool) {
        const free = await this.slots.free(doctor.id, date);
        for (const time of free) {
          const hour = Number(time.slice(0, 2));
          if (evening ? hour < 12 : hour >= 12) continue;
          if (date === currentDate) {
            const [h, m] = time.split(':').map(Number);
            if (h * 60 + m <= currentMinutes + 30) continue;
          }
          if (tried.has(`${doctor.id}|${date}|${time}`)) continue;
          return { doctor, date, time };
        }
      }
    }
    return null;
  }

  private async persist(name: string, phone: string, doctorId: number, date: string, time: string, note?: string) {
    return this.ds.transaction(async (m) => {
      const doctorRepo = m.getRepository(Doctor);
      const clinicRepo = m.getRepository(Clinic);
      const patientRepo = m.getRepository(Patient);
      const apptRepo = m.getRepository(Appointment);

      const doctor = await doctorRepo.findOne({ where: { id: doctorId } });
      if (!doctor) throw new HttpException({ ok: false, error: 'nodoctor' }, 409);
      const clinic = doctor.clinicId === null ? null : await clinicRepo.findOne({ where: { id: doctor.clinicId } });

      const nameNorm = norm(name);
      const mobileNorm = normPhone(phone) || null;
      let patient = await patientRepo.findOne({
        where: { nameNorm, mobileNorm } as FindOptionsWhere<Patient>,
      });
      if (patient) {
        const count = await apptRepo.count({ where: { patientId: patient.id, active: true } });
        if (count >= MAX_ACTIVE) throw new HttpException({ ok: false, error: 'limit' }, 409);
      } else {
        patient = patientRepo.create({ name, phone, nameNorm, mobileNorm });
        patient = await patientRepo.save(patient);
      }

      const appt = apptRepo.create({
        doctorId,
        patientId: patient.id,
        date,
        time,
        status: 'محجوز',
        active: true,
        version: 1,
        source: 'online',
        bookingNote: note ? note.trim().substring(0, 500) : null,
      });
      const saved = await apptRepo.save(appt);
      saved.bookingRef = String(saved.id).toUpperCase();
      await apptRepo.save(saved);
      return { saved, doctor, clinicName: clinic?.name ?? '' };
    });
  }

  async publicSlots(doctorId: number, date: string) {
    if (!Number.isInteger(doctorId) || doctorId <= 0 || !isValidDateStr(date)) {
      throw new HttpException({ ok: false, error: 'noslot' }, 422);
    }
    const doctor = await this.doctors.findOne({ where: { id: doctorId, active: true } });
    if (!doctor) throw new HttpException({ ok: false, error: 'nodoctor' }, 404);
    return { ok: true, doctorId, date, free: await this.slots.free(doctorId, date) };
  }

  private async findOwnBooking(dto: BookingLookupInput) {
    const ref = String(dto.ref ?? '')
      .trim()
      .toUpperCase();
    const phone = normPhone(typeof (dto.phone ?? dto.mobile) === 'string' ? String(dto.phone ?? dto.mobile) : '');
    // Privacy: ref alone or phone alone never reveals a booking; both must
    // match, and every mismatch returns the same not-found shape.
    if (!ref || ref.length > 32 || !phone) throw new HttpException({ ok: false, error: 'notfound' }, 404);
    const appt = await this.appts.findOne({ where: { bookingRef: ref } });
    if (!appt || appt.patientId === null) throw new HttpException({ ok: false, error: 'notfound' }, 404);
    const patient = await this.patients.findOne({ where: { id: appt.patientId } });
    if (!patient || normPhone(patient.mobileNorm || patient.phone || '') !== phone) {
      throw new HttpException({ ok: false, error: 'notfound' }, 404);
    }
    const doctor = appt.doctorId === null ? null : await this.doctors.findOne({ where: { id: appt.doctorId } });
    const clinic = doctor?.clinicId ? await this.clinics.findOne({ where: { id: doctor.clinicId } }) : null;
    return { appt, doctor, clinic };
  }

  private bookingView(appt: Appointment, doctor: Doctor | null, clinic: Clinic | null) {
    return {
      ok: true,
      ref: appt.bookingRef,
      doctor: doctor?.name ?? '',
      clinic: clinic?.name ?? '',
      date: appt.date,
      time: appt.time,
      status: appt.status,
      active: appt.active,
      cancellable: appt.active && appt.status === 'محجوز' && appt.date >= today(),
    };
  }

  async lookup(dto: BookingLookupInput) {
    const { appt, doctor, clinic } = await this.findOwnBooking(dto);
    return this.bookingView(appt, doctor, clinic);
  }

  async cancelOwn(dto: BookingLookupInput) {
    const { appt, doctor, clinic } = await this.findOwnBooking(dto);
    if (!appt.active || appt.status !== 'محجوز' || appt.date < today()) {
      throw new HttpException({ ok: false, error: 'notcancellable' }, 409);
    }
    const updated = await this.ds.transaction(async (m) => {
      const repo = m.getRepository(Appointment);
      const result = await repo
        .createQueryBuilder()
        .update(Appointment)
        .set({ status: 'ملغي', active: false, version: () => 'version + 1' })
        .where('id = :id AND active = true AND status = :status', { id: appt.id, status: 'محجوز' })
        .execute();
      if (!result.affected) throw new HttpException({ ok: false, error: 'notcancellable' }, 409);
      return repo.findOne({ where: { id: appt.id } });
    });
    return this.bookingView(updated!, doctor, clinic);
  }

  private success(saved: Appointment, doctor: Doctor, clinicName: string) {
    return {
      ok: true,
      ref: saved.id,
      bookingRef: saved.bookingRef,
      doctor: doctor.name,
      clinic: clinicName,
      date: saved.date,
      time: saved.time,
    };
  }
}
