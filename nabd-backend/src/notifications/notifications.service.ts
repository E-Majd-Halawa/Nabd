import { Injectable } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Notification } from '../entities/ops.entities';
import { isValidType, stripPayload } from './types';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  async create(
    type: string,
    targetRole: string,
    payload: Record<string, unknown>,
    _targetDoctorId?: number | null,
    _targetUserId?: number | null,
  ): Promise<Notification> {
    if (!isValidType(type)) throw new Error(`Unknown notification type: ${type}`);
    const cleanPayload = stripPayload(type, payload);
    const notif = this.repo.create({
      type,
      targetRole,
      payload: cleanPayload,
      isRead: false,
    });
    return this.repo.save(notif);
  }

  async listForUser(
    userId: number,
    role: string,
    doctorId: number | null,
    opts: { unread?: boolean; type?: string; limit?: number; cursor?: string } = {},
  ) {
    const rawLimit = opts.limit !== undefined && opts.limit !== null ? Number(opts.limit) : 50;
    const limit = Math.min(Math.max(isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50, 1), 200);
    // Visibility: targetRole = role OR targetDoctorId = doctorId
    // Since the entity doesn't have targetDoctorId/targetUserId, we filter by targetRole
    const qb = this.repo.createQueryBuilder('n').where('n.target_role = :role', { role });
    if (opts.unread) qb.andWhere('n.is_read = false');
    if (opts.type) qb.andWhere('n.type = :type', { type: opts.type });
    qb.orderBy('n.id', 'DESC').take(limit);
    const items = await qb.getMany();
    return { items, nextCursor: null };
  }

  async unreadCount(role: string): Promise<number> {
    return this.repo.count({ where: { targetRole: role, isRead: false } });
  }

  async markRead(id: number, role: string): Promise<void> {
    // Scope the update to the caller's role so a guessed id cannot mark
    // another role's notification as read.
    await this.repo.update({ id, targetRole: role }, { isRead: true });
  }

  async readAll(role: string): Promise<void> {
    await this.repo.update({ targetRole: role, isRead: false }, { isRead: true });
  }
}
