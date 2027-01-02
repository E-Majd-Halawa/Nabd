import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MedicalDocument } from './medical-document.entity';
import { Visit } from '../entities/clinical.entities';
import { AuthedUser } from '../common/request.types';
import { UserRole } from '../entities/core.entities';
import { today } from '../common/dates';

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(MedicalDocument) private readonly repo: Repository<MedicalDocument>,
    @InjectRepository(Visit) private readonly visits: Repository<Visit>,
  ) {}

  async create(visitId: number, user: AuthedUser, body: { kind?: string; data?: unknown }) {
    const kind = body?.kind;
    if (!kind || !['certificate', 'sick_leave', 'referral'].includes(kind)) throw new BadRequestException({ code: 'validation_failed' });
    const visit = await this.visits.findOne({ where: { id: visitId } });
    if (!visit) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && (!user.doctorId || visit.doctorId !== user.doctorId)) {
      throw new NotFoundException();
    }
    const data = body?.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
    const doc = this.repo.create({
      kind,
      visitId,
      patientId: visit.patientId ?? 0,
      doctorId: visit.doctorId ?? user.doctorId ?? 0,
      number: `${kind.toUpperCase().slice(0, 3)}-${today().slice(0, 4)}-${Date.now()}`,
      data,
    });
    return this.repo.save(doc);
  }

  async list(user: AuthedUser) {
    const where = user.role === UserRole.DOCTOR && user.doctorId ? { doctorId: user.doctorId } : {};
    return this.repo.find({ where, order: { id: 'ASC' }, take: 1000 });
  }

  async get(id: number, user: AuthedUser) {
    const doc = await this.repo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && doc.doctorId !== user.doctorId) throw new NotFoundException();
    return doc;
  }

  async voidDoc(id: number, user: AuthedUser, body: { reason?: string }) {
    const doc = await this.repo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && doc.doctorId !== user.doctorId) throw new NotFoundException();
    const reason = (body?.reason || '').trim();
    if (reason.length > 500) throw new BadRequestException({ code: 'validation_failed' });
    doc.voidedAt = new Date();
    doc.voidReason = reason || 'ملغى من اللوحة';
    return this.repo.save(doc);
  }
}
