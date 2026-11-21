import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Patient } from '../entities/clinical.entities';
import { Appointment } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { isUniqueViolation } from '../common/db-errors';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
  ) {}

  async list(role: UserRole, userId: number, doctorId: number | null, q?: string, limit = 50, offset = 0) {
    const qb = this.patients.createQueryBuilder('p');
    if (q) {
      qb.where('p.name ILIKE :q OR p.phone ILIKE :q', { q: `%${q}%` });
    }
    if (role === UserRole.DOCTOR && doctorId) {
      const rows = await this.appts.find({ where: { doctorId }, select: ['patientId'] });
      const ids = [...new Set(rows.map((r) => r.patientId).filter((x): x is number => x !== null && x !== undefined))];
      if (ids.length === 0) return { items: [], total: 0 };
      qb.andWhere('p.id IN (:...ids)', { ids });
    }
    const [items, total] = await qb.orderBy('p.id', 'ASC').skip(offset).take(Math.min(limit, 200)).getManyAndCount();
    return { items, total };
  }

  async get(id: number, role: UserRole, doctorId: number | null) {
    const p = await this.patients.findOne({ where: { id } });
    if (!p) throw new NotFoundException();
    if (role === UserRole.DOCTOR && doctorId) {
      const link = await this.appts.findOne({ where: { patientId: id, doctorId } });
      if (!link) throw new NotFoundException();
    }
    return p;
  }

  async create(dto: Partial<Patient>) {
    try {
      return await this.patients.save(this.patients.create(dto));
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_patient', message: 'duplicate patient' });
      throw e;
    }
  }

  async update(id: number, dto: Partial<Patient>, role: UserRole, doctorId: number | null) {
    const p = await this.get(id, role, doctorId);
    Object.assign(p, dto);
    return this.patients.save(p);
  }

  async remove(id: number, role: UserRole, doctorId: number | null) {
    const p = await this.get(id, role, doctorId);
    await this.patients.remove(p);
    return { ok: true };
  }
}
