import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MedicalDocument } from './medical-document.entity';
import { AuthedUser } from '../common/request.types';
import { UserRole } from '../entities/core.entities';

@Injectable()
export class DocumentsService {
  constructor(@InjectRepository(MedicalDocument) private readonly repo: Repository<MedicalDocument>) {}

  async create(visitId: number, user: AuthedUser, body: { kind?: string; data?: unknown }) {
    const kind = body?.kind;
    if (!kind || !['certificate', 'sick_leave', 'referral'].includes(kind)) throw new BadRequestException({ code: 'validation_failed' });
    const data = body?.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
    const doc = this.repo.create({
      kind,
      visitId,
      patientId: 0,
      doctorId: user.doctorId ?? 0,
      number: `${kind.toUpperCase().slice(0, 3)}-2026-${Date.now()}`,
      data,
    });
    return this.repo.save(doc);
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
    if (reason.length < 3) throw new BadRequestException({ code: 'validation_failed' });
    doc.voidedAt = new Date();
    doc.voidReason = reason;
    return this.repo.save(doc);
  }
}
