import { Injectable, NotFoundException, ConflictException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Patient } from '../entities/clinical.entities';
import { Appointment } from '../entities/clinical.entities';
import { UserRole } from '../entities/core.entities';
import { isUniqueViolation } from '../common/db-errors';
import { norm, normPhone } from '../common/text';
import { today } from '../common/dates';

function regStatusOf(p: Patient): string {
  const hasName = !!p.name && p.name.trim().length >= 2;
  const hasBirth = !!p.birth;
  const hasGender = !!p.gender;
  const hasMobile = !!(p.mobile || p.phone);
  return hasName && hasBirth && hasGender && hasMobile ? 'complete' : 'incomplete';
}
import { filterFields } from '../common/permissions';

@Injectable()
export class PatientsService {
  private readonly logger = new Logger(PatientsService.name);

  constructor(
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  async list(role: UserRole, userId: number, doctorId: number | null, q?: string, limit = 50, offset = 0) {
    const lim = Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), 200) : 50;
    const off = Number.isFinite(offset) ? Math.max(Math.trunc(offset), 0) : 0;
    const qb = this.patients.createQueryBuilder('p');
    if (q) {
      qb.where('p.name ILIKE :q OR p.phone ILIKE :q', { q: `%${q}%` });
    }
    if (role === UserRole.DOCTOR) {
      // Fail closed: a doctor account without a linked doctor row must not see
      // every patient in the clinic.
      if (!doctorId) return { items: [], total: 0 };
      const rows = await this.appts.find({ where: { doctorId }, select: ['patientId'] });
      const ids = [...new Set(rows.map((r) => r.patientId).filter((x): x is number => x !== null && x !== undefined))];
      if (ids.length === 0) return { items: [], total: 0 };
      qb.andWhere('p.id IN (:...ids)', { ids });
    }
    const [items, total] = await qb.orderBy('p.id', 'ASC').skip(off).take(lim).getManyAndCount();
    return { items, total };
  }

  async get(id: number, role: UserRole, doctorId: number | null) {
    const p = await this.patients.findOne({ where: { id } });
    if (!p) throw new NotFoundException();
    if (role === UserRole.DOCTOR) {
      if (!doctorId) throw new NotFoundException();
      const link = await this.appts.findOne({ where: { patientId: id, doctorId } });
      if (!link) throw new NotFoundException();
    }
    return p;
  }

  async card(id: number, role: UserRole, doctorId: number | null, userId: number) {
    const p = await this.get(id, role, doctorId);
    const todayStr = today();
    const appts = await this.appts.find({ where: { patientId: id, active: true } });
    const upcoming = appts
      .filter((a) => a.date >= todayStr)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.time < b.time ? -1 : a.time > b.time ? 1 : a.id - b.id))
      .slice(0, 5)
      .map((a) => ({
        id: a.id,
        date: a.date,
        time: a.time,
        status: a.status,
        doctorId: a.doctorId,
      }));
    const sanitized = { ...p } as Record<string, unknown>;
    delete sanitized.mobileNorm;
    delete sanitized.nameNorm;
    // audit (best-effort: no audit_log table in this scaffold; see open question)
    this.logger.log(`patient.card userId=${userId} patientId=${id}`);
    return { patient: filterFields('patient', role, sanitized), appointments: upcoming };
  }

  private async findStrong(
    repo: Repository<Patient>,
    nameNorm: string,
    mobileNorm: string | null,
    birth: string | null,
    excludeId?: number,
  ) {
    const qb = repo.createQueryBuilder('p');
    const conds: string[] = [];
    const params: Record<string, unknown> = { nn: nameNorm, mn: mobileNorm, birth };
    if (mobileNorm) {
      conds.push('(p.mobileNorm = :mn AND p.nameNorm = :nn)');
    }
    if (birth) {
      conds.push('(p.nameNorm = :nn AND p.birth = :birth)');
    }
    if (conds.length === 0) return [];
    let where = conds.join(' OR ');
    if (excludeId) where = `(${where}) AND p.id <> :excludeId`;
    params.excludeId = excludeId;
    return qb.where(where, params).take(5).getMany();
  }

  private async findPossible(repo: Repository<Patient>, mobileNorm: string | null, nameNorm: string, excludeId?: number) {
    if (!mobileNorm) return [];
    const qb = repo.createQueryBuilder('p').where('p.mobileNorm = :mn AND p.nameNorm <> :nn', { mn: mobileNorm, nn: nameNorm });
    if (excludeId) qb.andWhere('p.id <> :excludeId', { excludeId });
    return qb.take(5).getMany();
  }

  async findDuplicates(name: string, mobile: string, birth: string | null, role: UserRole) {
    const nameNorm = norm(name);
    const mobileNorm = normPhone(mobile) || null;
    const strong = await this.findStrong(this.patients, nameNorm, mobileNorm, birth);
    const possible = await this.findPossible(this.patients, mobileNorm, nameNorm);
    return {
      strong: strong.map((p) => filterFields('patient', role, p)),
      possible: possible.map((p) => filterFields('patient', role, p)),
    };
  }

  async create(dto: Partial<Patient>, role: UserRole, force = false) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Patient);
      const name = (dto.name ?? '').toString();
      const phone = dto.phone ?? null;
      const birth = dto.birth ?? null;
      // Bound free-text columns to their DB widths so oversized input returns a
      // clean 400 instead of a 500 from PostgreSQL.
      if (name.length > 200) throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'name' }] });
      if (phone && String(phone).length > 32) throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'phone' }] });
      if (dto.nationalId !== undefined && dto.nationalId !== null && String(dto.nationalId).length > 20)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'nationalId' }] });
      if (dto.address !== undefined && dto.address !== null && String(dto.address).length > 255)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'address' }] });
      if (dto.gender !== undefined && dto.gender !== null && String(dto.gender).length > 20)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'gender' }] });
      const nameNorm = norm(name);
      const mobileNorm = normPhone(phone) || null;

      const lockKey = mobileNorm || nameNorm;
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);

      const strong = await this.findStrong(repo, nameNorm, mobileNorm, birth);
      const possible = await this.findPossible(repo, mobileNorm, nameNorm);

      if (strong.length > 0 && !force) {
        throw new ConflictException({
          code: 'duplicate_patient',
          message: 'duplicate patient',
          details: {
            candidates: strong.map((p) => filterFields('patient', role, p)),
            possible: possible.length,
          },
        });
      }

      // Whitelist writable columns. A spread here would let a client inject
      // server-owned fields (id/version/regStatus/createdAt) or the normalized
      // duplicate-detection columns, so every field is copied explicitly.
      const p = repo.create({
        name,
        phone,
        mobile: dto.mobile ?? null,
        gender: dto.gender ?? null,
        birth,
        address: dto.address ?? null,
        allergies: dto.allergies !== undefined ? String(dto.allergies).trim() : '',
        nationalId: dto.nationalId ?? null,
        mobileNorm,
        nameNorm,
      });
      p.regStatus = regStatusOf(p);
      try {
        return await repo.save(p);
      } catch (e: unknown) {
        if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_patient', message: 'duplicate patient' });
        throw e;
      }
    });
  }

  async update(id: number, dto: Partial<Patient>, role: UserRole, doctorId: number | null, force = false) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Patient);
      const p = await repo.findOne({ where: { id } });
      if (!p) throw new NotFoundException();
      if (role === UserRole.DOCTOR) {
        if (!doctorId) throw new NotFoundException();
        const link = await this.appts.findOne({ where: { patientId: id, doctorId } });
        if (!link) throw new NotFoundException();
      }

      const changed = dto.name !== undefined || dto.phone !== undefined || dto.birth !== undefined;
      if (changed) {
        const newName = dto.name !== undefined ? dto.name : p.name;
        const newPhone = dto.phone !== undefined ? dto.phone : p.phone;
        const newBirth = dto.birth !== undefined ? dto.birth : p.birth;
        const nameNorm = norm(newName);
        const mobileNorm = normPhone(newPhone) || null;
        const lockKey = mobileNorm || nameNorm;
        await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);

        const strong = await this.findStrong(repo, nameNorm, mobileNorm, newBirth, id);
        const possible = await this.findPossible(repo, mobileNorm, nameNorm, id);
        if (strong.length > 0 && !force) {
          throw new ConflictException({
            code: 'duplicate_patient',
            message: 'duplicate patient',
            details: {
              candidates: strong.map((pp) => filterFields('patient', role, pp)),
              possible: possible.length,
            },
          });
        }
      }

      if (dto.name !== undefined) p.name = dto.name;
      if (dto.phone !== undefined) p.phone = dto.phone;
      if (dto.mobile !== undefined) p.mobile = dto.mobile;
      if (dto.gender !== undefined) p.gender = dto.gender;
      if (dto.birth !== undefined) p.birth = dto.birth;
      if (dto.nationalId !== undefined) p.nationalId = dto.nationalId;
      if (dto.address !== undefined) p.address = dto.address;
      if (dto.name !== undefined && dto.name !== null && String(dto.name).length > 200)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'name' }] });
      if (dto.phone !== undefined && dto.phone !== null && String(dto.phone).length > 32)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'phone' }] });
      if (dto.nationalId !== undefined && dto.nationalId !== null && String(dto.nationalId).length > 20)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'nationalId' }] });
      if (dto.address !== undefined && dto.address !== null && String(dto.address).length > 255)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'address' }] });
      if (dto.gender !== undefined && dto.gender !== null && String(dto.gender).length > 20)
        throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'gender' }] });
      // allergy list (frontend: patients.js `pAllergies`); needed by the prescription
      // allergy check (step 21). Kept out of the generic patient responses (field filtering).
      if (dto.allergies !== undefined) p.allergies = String(dto.allergies).trim();
      p.nameNorm = norm(p.name);
      p.mobileNorm = normPhone(p.phone) || null;
      p.regStatus = regStatusOf(p);
      return await repo.save(p);
    });
  }

  async remove(id: number, role: UserRole, doctorId: number | null) {
    const p = await this.get(id, role, doctorId);
    await this.patients.remove(p);
    return { ok: true };
  }
}
