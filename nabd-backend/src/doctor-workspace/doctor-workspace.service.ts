import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DoctorNote, DoctorTask } from './doctor-note.entity';
import { AuthedUser } from '../common/request.types';
import { textOf } from '../common/text';

@Injectable()
export class DoctorWorkspaceService {
  constructor(
    @InjectRepository(DoctorNote) private readonly repo: Repository<DoctorNote>,
    @InjectRepository(DoctorTask) private readonly tasks: Repository<DoctorTask>,
  ) {}

  private scopeDoctor(user: AuthedUser, body?: Record<string, unknown>): number {
    const fromBody = body && (body.doctor !== undefined || body.doctorId !== undefined) ? Number(body.doctorId ?? body.doctor) : NaN;
    const did = user.doctorId ?? (Number.isInteger(fromBody) && fromBody > 0 ? fromBody : null);
    if (!did) throw new BadRequestException({ code: 'doctor_required' });
    return did;
  }

  async listTasks(user: AuthedUser) {
    const where = user.doctorId ? { doctorId: user.doctorId } : {};
    return this.tasks.find({ where, order: { id: 'ASC' }, take: 1000 });
  }
  async createTask(user: AuthedUser, body: Record<string, unknown>) {
    const title = textOf(body.title ?? body.text ?? '').trim();
    if (!title || title.length > 300) throw new BadRequestException({ code: 'validation_failed' });
    const patient = body.patientId ?? body.patient;
    return this.tasks.save(
      this.tasks.create({
        doctorId: this.scopeDoctor(user, body),
        patientId: patient === '' || patient === null || patient === undefined ? null : Number(patient),
        title,
        note: textOf(body.note ?? '').slice(0, 2000),
        due: typeof body.due === 'string' && body.due ? body.due : null,
        priority: typeof body.priority === 'string' && body.priority ? body.priority.slice(0, 32) : 'عادي',
        done: body.done === true,
        doneAt: body.done === true ? new Date() : null,
      }),
    );
  }
  async patchTask(user: AuthedUser, id: number, body: Record<string, unknown>) {
    const t = await this.tasks.findOne({ where: { id } });
    if (!t || (user.doctorId && t.doctorId !== user.doctorId)) throw new NotFoundException();
    if (body.title !== undefined || body.text !== undefined) {
      const title = textOf(body.title ?? body.text ?? '').trim();
      if (!title) throw new BadRequestException({ code: 'validation_failed' });
      t.title = title.slice(0, 300);
    }
    if (body.note !== undefined) t.note = textOf(body.note).slice(0, 2000);
    if (body.due !== undefined) t.due = typeof body.due === 'string' && body.due ? body.due : null;
    if (body.priority !== undefined) t.priority = textOf(body.priority).slice(0, 32);
    if (body.patient !== undefined || body.patientId !== undefined) {
      const patient = body.patientId ?? body.patient;
      t.patientId = patient === '' || patient === null || patient === undefined ? null : Number(patient);
    }
    if (body.done !== undefined) {
      t.done = body.done === true;
      t.doneAt = t.done ? new Date() : null;
    }
    return this.tasks.save(t);
  }
  async deleteTask(user: AuthedUser, id: number) {
    const t = await this.tasks.findOne({ where: { id } });
    if (!t || (user.doctorId && t.doctorId !== user.doctorId)) throw new NotFoundException();
    await this.tasks.remove(t);
    return { ok: true, id };
  }

  async listNotes(user: AuthedUser, patientId?: number) {
    const where: Record<string, unknown> = {};
    if (user.doctorId) where.doctorId = user.doctorId;
    if (patientId) where.patientId = patientId;
    return this.repo.find({ where, order: { id: 'ASC' }, take: 1000 });
  }
  async createNote(user: AuthedUser, body: Record<string, unknown>) {
    const text = textOf(body.text ?? body.body ?? '').trim();
    if (!text || text.length > 5000) throw new BadRequestException({ code: 'validation_failed' });
    const patient = body.patientId ?? body.patient;
    const note = this.repo.create({
      doctorId: this.scopeDoctor(user, body),
      patientId: patient === '' || patient === null || patient === undefined ? null : Number(patient),
      text,
      title: textOf(body.title ?? '').slice(0, 200),
      color: textOf(body.color ?? '').slice(0, 32),
      pinned: body.pinned === true,
    });
    return this.repo.save(note);
  }
  async patchNote(user: AuthedUser, id: number, body: Record<string, unknown>) {
    const note = await this.repo.findOne({ where: { id } });
    if (!note || (user.doctorId && note.doctorId !== user.doctorId)) throw new NotFoundException();
    if (body.text !== undefined || body.body !== undefined) note.text = textOf(body.text ?? body.body ?? '').slice(0, 5000);
    if (body.title !== undefined) note.title = textOf(body.title).slice(0, 200);
    if (body.color !== undefined) note.color = textOf(body.color).slice(0, 32);
    if (body.pinned !== undefined) note.pinned = body.pinned === true;
    if (body.patient !== undefined || body.patientId !== undefined) {
      const patient = body.patientId ?? body.patient;
      note.patientId = patient === '' || patient === null || patient === undefined ? null : Number(patient);
    }
    return this.repo.save(note);
  }
  async deleteNote(user: AuthedUser, id: number) {
    const note = await this.repo.findOne({ where: { id } });
    if (!note || (user.doctorId && note.doctorId !== user.doctorId)) throw new NotFoundException();
    await this.repo.remove(note);
    return { ok: true, id };
  }
}
