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
      targetUserId: _targetUserId ?? null,
      readBy: [],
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
    const qb = this.repo
      .createQueryBuilder('n')
      .where('(n.target_user_id = :uid OR (n.target_user_id IS NULL AND n.target_role = :role))', { uid: userId, role });
    if (opts.unread) qb.andWhere(`NOT (n.read_by @> :uidJson::jsonb)`, { uidJson: JSON.stringify([userId]) });
    if (opts.type) qb.andWhere('n.type = :type', { type: opts.type });
    qb.orderBy('n.id', 'DESC').take(limit);
    const rows = await qb.getMany();
    const items = rows.map((n) => ({ ...n, isRead: (n.readBy || []).includes(userId) }));
    return { items, nextCursor: null };
  }

  async unreadCount(role: string, userId?: number): Promise<number> {
    if (!userId) return this.repo.count({ where: { targetRole: role, isRead: false } });
    const rows = await this.ds.query<Array<{ c: string }>>(
      `SELECT count(*) AS c FROM notifications
        WHERE (target_user_id=$1 OR (target_user_id IS NULL AND target_role=$2))
          AND NOT (read_by @> $3::jsonb)`,
      [userId, role, JSON.stringify([userId])],
    );
    return Number(rows[0].c);
  }

  async markRead(id: number, role: string, userId?: number): Promise<void> {
    if (userId) {
      await this.ds.query(
        `UPDATE notifications SET read_by = read_by || $3::jsonb, is_read = true
          WHERE id=$1 AND (target_user_id=$2 OR (target_user_id IS NULL AND target_role=$4))
            AND NOT (read_by @> $3::jsonb)`,
        [id, userId, JSON.stringify([userId]), role],
      );
      return;
    }
    await this.repo.update({ id, targetRole: role }, { isRead: true });
  }

  async readAll(role: string, userId?: number): Promise<void> {
    if (userId) {
      await this.ds.query(
        `UPDATE notifications SET read_by = read_by || $2::jsonb, is_read = true
          WHERE (target_user_id=$1 OR (target_user_id IS NULL AND target_role=$3))
            AND NOT (read_by @> $2::jsonb)`,
        [userId, JSON.stringify([userId]), role],
      );
      return;
    }
    await this.repo.update({ targetRole: role, isRead: false }, { isRead: true });
  }

  /** Panel notify(): {to: role|'', user: userId|null, type, text, link}. */
  async createPanel(body: Record<string, unknown>) {
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
    if (!text) throw new Error('validation_failed');
    const targetUserId = body.user ? Number(body.user) : null;
    const targetRole = typeof body.to === 'string' && body.to ? body.to.slice(0, 64) : targetUserId ? '' : 'admin';
    const notif = this.repo.create({
      type: 'panel',
      targetRole,
      targetUserId,
      payload: {
        text,
        link: typeof body.link === 'string' ? body.link.slice(0, 300) : '',
        panelType: typeof body.type === 'string' ? body.type.slice(0, 64) : 'info',
      },
      isRead: false,
      readBy: [],
    });
    return this.repo.save(notif);
  }
}
