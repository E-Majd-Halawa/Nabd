import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Template } from './template.entity';
import { AuthedUser } from '../common/request.types';
import { UserRole } from '../entities/core.entities';

@Injectable()
export class TemplatesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Template) private readonly repo: Repository<Template>,
  ) {}

  async list(user: AuthedUser, kind?: string) {
    const qb = this.repo.createQueryBuilder('t');
    if (user.role !== UserRole.ADMIN) qb.where('t.owner_doctor_id = :did OR t.shared = true', { did: user.doctorId });
    if (kind) qb.andWhere('t.kind = :kind', { kind });
    return qb.orderBy('t.id', 'ASC').getMany();
  }

  async create(user: AuthedUser, body: { kind?: string; name?: string; data?: unknown; shared?: boolean }) {
    const kind = body?.kind;
    if (!kind || !['dx', 'rx', 'fav'].includes(kind)) throw new BadRequestException({ code: 'validation_failed' });
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 80) throw new BadRequestException({ code: 'validation_failed' });
    const data = body?.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
    const shared = !!body?.shared;
    const ownerDoctorId = shared ? null : user.doctorId;
    const existing = await this.repo.findOne({ where: { ownerDoctorId: ownerDoctorId ?? undefined, kind, name } });
    if (existing) throw new BadRequestException({ code: 'template_exists' });
    return this.repo.save(this.repo.create({ kind, ownerDoctorId, shared, name, data }));
  }

  async update(id: number, user: AuthedUser, body: { name?: string; data?: unknown; shared?: boolean }) {
    const t = await this.repo.findOne({ where: { id } });
    if (!t) throw new NotFoundException();
    if (t.shared && user.role !== UserRole.ADMIN) throw new BadRequestException({ code: 'forbidden' });
    if (!t.shared && t.ownerDoctorId !== user.doctorId) throw new NotFoundException();
    if (typeof body?.name === 'string' && body.name.trim()) t.name = body.name.trim().slice(0, 80);
    if (body?.data && typeof body.data === 'object') t.data = body.data as Record<string, unknown>;
    return this.repo.save(t);
  }

  async remove(id: number, user: AuthedUser) {
    const t = await this.repo.findOne({ where: { id } });
    if (!t) throw new NotFoundException();
    if (t.shared && user.role !== UserRole.ADMIN) throw new BadRequestException({ code: 'forbidden' });
    if (!t.shared && t.ownerDoctorId !== user.doctorId) throw new NotFoundException();
    await this.repo.remove(t);
    return { ok: true };
  }
}
