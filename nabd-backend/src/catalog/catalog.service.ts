import { Injectable, BadRequestException, InternalServerErrorException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Clinic, Specialty, Nationality, Service } from '../entities/catalog.entities';
import { Doctor } from '../entities/clinical.entities';
import { User } from '../entities/core.entities';
import { UserCreateDto } from './user-create.dto';

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(Clinic) private readonly clinics: Repository<Clinic>,
    @InjectRepository(Specialty) private readonly specialties: Repository<Specialty>,
    @InjectRepository(Nationality) private readonly nationalities: Repository<Nationality>,
    @InjectRepository(Service) private readonly services: Repository<Service>,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
    @InjectRepository(User) private readonly users: Repository<User>,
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
  specialtyCreate(d: Partial<Specialty>) {
    return this.specialties.save(this.specialties.create(d));
  }
  specialtyUpdate(id: number, d: Partial<Specialty>) {
    return this.specialties.update(id, d).then(() => this.specialties.findOne({ where: { id } }));
  }
  specialtyDelete(id: number) {
    return this.specialties.delete(id);
  }
  // Users
  usersList() {
    return this.users.find({ take: 200 });
  }
  async userCreate(dto: UserCreateDto) {
    const password = dto.password;
    const user = this.users.create({
      username: dto.username,
      passwordHash: await bcrypt.hash(password, 10),
      role: dto.role,
      isActive: dto.isActive !== false,
      doctorId: dto.doctorId ? Number(dto.doctorId) : null,
    });
    try {
      const result = await this.users.save(user);
      return result;
    } catch (e) {
      const err = e as { code?: string; message?: string };
      // Duplicate username -> 409
      if (err.code === '23505') {
        throw new BadRequestException({ code: 'duplicate_username', message_ar: 'اسم المستخدم مستخدم بالفعل' });
      }
      // Foreign key violation (e.g. doctor_id references non-existent doctor)
      if (err.code === '23503') {
        throw new BadRequestException({ code: 'invalid_doctor_ref', message_ar: 'المرجع الطبي غير صالح' });
      }
      throw new InternalServerErrorException({ code: 'internal_error', message_ar: 'خطأ في السيرفر' });
    }
  }
  userUpdate(id: number, d: Partial<User>) {
    return this.users.update(id, d).then(() => this.users.findOne({ where: { id } }));
  }
  userDelete(id: number) {
    return this.users.delete(id);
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
  serviceCreate(d: Partial<Service>) {
    return this.services.save(this.services.create(d));
  }
  serviceUpdate(id: number, d: Partial<Service>) {
    return this.services.update(id, d).then(() => this.services.findOne({ where: { id } }));
  }
  serviceDelete(id: number) {
    return this.services.delete(id);
  }

  // Doctors
  doctorsList() {
    return this.doctors.find({ take: 100 });
  }
  doctorCreate(d: Partial<Doctor>) {
    return this.doctors.save(this.doctors.create(d));
  }
  doctorUpdate(id: number, d: Partial<Doctor>) {
    return this.doctors.update(id, d).then(() => this.doctors.findOne({ where: { id } }));
  }
  doctorDelete(id: number) {
    return this.doctors.delete(id);
  }
}
