import { Injectable, BadRequestException, ConflictException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Clinic, Specialty, Nationality, Service } from '../entities/catalog.entities';
import { Doctor } from '../entities/clinical.entities';
import { Session, User, UserRole } from '../entities/core.entities';
import { UserCreateDto } from './user-create.dto';
import { UserUpdateDto } from './user-update.dto';
import { pgErrorCode } from '../common/db-errors';

const BCRYPT_ROUNDS = 10;

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
    @InjectRepository(Specialty) private readonly specialties: Repository<Specialty>,
    @InjectRepository(Nationality) private readonly nationalities: Repository<Nationality>,
    @InjectRepository(Service) private readonly services: Repository<Service>,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  // Clinics
  clinicsList() {
    return this.clinics.find({ take: 200 });
  }
  clinicCreate(d: Partial<Clinic>) {
    return this.clinics.save(this.clinics.create(d));
  }
  clinicUpdate(id: number, d: Partial<Clinic>) {
    return this.clinics.update(id, d).then(() => this.clinics.findOne({ where: { id } }));
  }
  clinicDelete(id: number) {
    return this.clinics.delete(id);
  }

  // Specialties
  specialtiesList() {
    return this.specialties.find({ take: 200 });
  }
  private specialtyData(d: Record<string, unknown>): Partial<Specialty> {
    const out: Partial<Specialty> = {};
    if (typeof d.name === 'string') out.name = d.name.trim().slice(0, 200);
    if (typeof d.nameEn === 'string') out.nameEn = d.nameEn.slice(0, 200);
    return out;
  }
  specialtyCreate(d: Record<string, unknown>) {
    const data = this.specialtyData(d ?? {});
    if (!data.name) throw new BadRequestException({ code: 'validation_failed' });
    return this.specialties.save(this.specialties.create(data));
  }
  async specialtyUpdate(id: number, d: Record<string, unknown>) {
    await this.specialties.update(id, this.specialtyData(d ?? {}));
    return this.specialties.findOne({ where: { id } });
  }
  specialtyDelete(id: number) {
    return this.specialties.delete(id);
  }
  // Users
  usersList() {
    return this.users.find({ take: 200, order: { id: 'ASC' } }).then((rows) => rows.map((u) => this.toPublicUser(u)));
  }

  // Never expose the hash (or the session counter) through the API.
  private toPublicUser(u: User) {
    return {
      id: u.id,
      username: u.username,
      role: u.role,
      isActive: u.isActive,
      doctorId: u.doctorId,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
  }

  private async assertDoctorExists(doctorId: number | null): Promise<void> {
    if (doctorId === null || doctorId === undefined) return;
    const doctor = await this.doctors.findOne({ where: { id: doctorId } });
    if (!doctor) throw new BadRequestException({ code: 'invalid_doctor_ref' });
  }

  private throwUserWriteError(err: unknown): never {
    const code = pgErrorCode(err);
    // Duplicate username -> 409
    if (code === '23505') throw new ConflictException({ code: 'duplicate_username' });
    // Foreign key violation (e.g. doctor_id references non-existent doctor)
    if (code === '23503') throw new BadRequestException({ code: 'invalid_doctor_ref' });
    throw new InternalServerErrorException({ code: 'internal_error' });
  }

  async userCreate(dto: UserCreateDto) {
    const doctorId = dto.doctorId ? Number(dto.doctorId) : null;
    await this.assertDoctorExists(doctorId);
    const user = this.users.create({
      username: dto.username,
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      role: dto.role,
      isActive: dto.isActive !== false,
      doctorId,
    });
    try {
      const result = await this.users.save(user);
      return this.toPublicUser(result);
    } catch (e) {
      this.throwUserWriteError(e);
    }
  }

  async userUpdate(id: number, dto: UserUpdateDto) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException({ code: 'user_not_found' });

    const patch: Partial<User> = {};
    if (dto.username !== undefined) patch.username = dto.username;
    if (dto.role !== undefined) patch.role = dto.role;
    if (dto.isActive !== undefined) patch.isActive = dto.isActive;
    if (dto.doctorId !== undefined) {
      patch.doctorId = dto.doctorId === null ? null : Number(dto.doctorId);
    } else if (dto.role !== undefined && dto.role !== UserRole.DOCTOR) {
      // A non-doctor account keeps no doctor link.
      patch.doctorId = null;
    }
    // Blank password (users.html leaves the field empty on edit) = keep current.
    if (dto.password !== undefined && dto.password.trim() !== '') {
      patch.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    }

    if (Object.keys(patch).length === 0) return this.toPublicUser(user);

    if (patch.doctorId !== undefined) await this.assertDoctorExists(patch.doctorId);

    try {
      await this.users.update(id, patch);
    } catch (e) {
      this.throwUserWriteError(e);
    }
    const fresh = await this.users.findOne({ where: { id } });
    if (!fresh) throw new NotFoundException({ code: 'user_not_found' });
    return this.toPublicUser(fresh);
  }

  async userDelete(id: number) {
    return this.ds.transaction(async (m) => {
      const user = await m.findOne(User, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new NotFoundException({ code: 'user_not_found' });
      await m.delete(Session, { userId: id });
      await m.delete(User, { id });
      return { id, deleted: true };
    });
  }

  // Nationalities
  nationalitiesList() {
    return this.nationalities.find({ take: 200 });
  }
  nationalityCreate(d: Partial<Nationality>) {
    return this.nationalities.save(this.nationalities.create(d));
  }
  nationalityUpdate(id: number, d: Partial<Nationality>) {
    return this.nationalities.update(id, d).then(() => this.nationalities.findOne({ where: { id } }));
  }
  nationalityDelete(id: number) {
    return this.nationalities.delete(id);
  }

  // Services
  servicesList() {
    return this.services.find({ take: 200 });
  }
  private serviceData(d: Record<string, unknown>): Partial<Service> {
    const out: Partial<Service> = {};
    if (typeof d.name === 'string') out.name = d.name.trim().slice(0, 200);
    if (d.price !== undefined) out.price = (Math.round(Number(d.price) * 100) / 100).toFixed(2);
    if (d.active !== undefined) out.active = d.active !== false;
    if (d.showOnSite !== undefined) out.showOnSite = d.showOnSite === true;
    const spec = d.specialtyId ?? d.specialty;
    if (spec !== undefined) out.specialtyId = spec === '' || spec === null ? null : Number(spec);
    if (typeof d.nameEn === 'string') out.nameEn = d.nameEn.slice(0, 200);
    if (typeof d.icon === 'string') out.icon = d.icon.slice(0, 64);
    if (typeof d.desc === 'string') out.desc = d.desc.slice(0, 2000);
    if (typeof d.descEn === 'string') out.descEn = d.descEn.slice(0, 2000);
    return out;
  }
  serviceCreate(d: Record<string, unknown>) {
    const data = this.serviceData(d ?? {});
    if (!data.name) throw new BadRequestException({ code: 'validation_failed' });
    return this.services.save(this.services.create(data));
  }
  async serviceUpdate(id: number, d: Record<string, unknown>) {
    await this.services.update(id, this.serviceData(d ?? {}));
    return this.services.findOne({ where: { id } });
  }
  serviceDelete(id: number) {
    return this.services.delete(id);
  }

  // Doctors
  doctorsList() {
    return this.doctors.find({ take: 100 });
  }
  private doctorData(d: Record<string, unknown>): Partial<Doctor> {
    const out: Partial<Doctor> = {};
    if (typeof d.name === 'string') out.name = d.name.trim().slice(0, 200);
    const clinic = d.clinicId ?? d.clinic;
    if (clinic !== undefined) out.clinicId = clinic === '' || clinic === null ? null : Number(clinic);
    const spec = d.specialtyId ?? d.specialty;
    if (spec !== undefined) out.specialtyId = spec === '' || spec === null ? null : Number(spec);
    if (d.active !== undefined) out.active = d.active !== false;
    if (d.schedule !== undefined) {
      if (d.schedule === null) out.schedule = null;
      else if (typeof d.schedule === 'object') {
        const sc = d.schedule as Record<string, unknown>;
        const days = Array.isArray(sc.days) ? sc.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6) : undefined;
        const open = sc.open !== undefined ? Number(sc.open) : undefined;
        const close = sc.close !== undefined ? Number(sc.close) : undefined;
        if ((open !== undefined && !(open >= 0 && open <= 24)) || (close !== undefined && !(close >= 0 && close <= 24)))
          throw new BadRequestException({ code: 'validation_failed' });
        if (open !== undefined && close !== undefined && open >= close) throw new BadRequestException({ code: 'validation_failed' });
        out.schedule = { days, open, close, slotMinutes: sc.slotMinutes !== undefined ? Number(sc.slotMinutes) : undefined };
      }
    }
    return out;
  }
  doctorCreate(d: Record<string, unknown>) {
    const data = this.doctorData(d ?? {});
    if (!data.name) throw new BadRequestException({ code: 'validation_failed' });
    return this.doctors.save(this.doctors.create(data));
  }
  async doctorUpdate(id: number, d: Record<string, unknown>) {
    await this.doctors.update(id, this.doctorData(d ?? {}));
    return this.doctors.findOne({ where: { id } });
  }
  doctorDelete(id: number) {
    return this.doctors.delete(id);
  }
}
