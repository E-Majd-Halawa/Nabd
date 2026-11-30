import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DoctorNote } from './doctor-note.entity';
import { AuthedUser } from '../common/request.types';

@Injectable()
export class DoctorWorkspaceService {
  constructor(@InjectRepository(DoctorNote) private readonly repo: Repository<DoctorNote>) {}

  listTasks(_user: AuthedUser) {
    return [];
  }
  createTask(_user: AuthedUser, _body: { text?: string }) {
    // placeholder - tasks not implemented as separate entity
    return { ok: true };
  }
  patchTask(_user: AuthedUser, _id: number, _body: { text?: string; done?: boolean }) {
    return { ok: true };
  }
  deleteTask(_user: AuthedUser, _id: number) {
    return { ok: true };
  }

  async listNotes(user: AuthedUser, patientId?: number) {
    const where: Record<string, unknown> = { doctorId: user.doctorId };
    if (patientId) where.patientId = patientId;
    return this.repo.find({ where, order: { id: 'DESC' } });
  }
  async createNote(user: AuthedUser, body: { text?: string; patientId?: number }) {
    const text = (body?.text || '').trim();
    if (!text || text.length > 2000) throw new BadRequestException({ code: 'validation_failed' });
    const note = this.repo.create({ doctorId: user.doctorId!, patientId: body?.patientId ?? null, text });
    return this.repo.save(note);
  }
  async deleteNote(user: AuthedUser, id: number) {
    const note = await this.repo.findOne({ where: { id, doctorId: user.doctorId! } });
    if (!note) throw new NotFoundException();
    await this.repo.remove(note);
    return { ok: true };
  }
}
