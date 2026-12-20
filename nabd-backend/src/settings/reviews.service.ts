import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Review } from '../entities/ops.entities';
import { isUniqueViolation } from '../common/db-errors';
import { isValidDateStr, CLINIC_TZ } from '../common/dates';
import { cleanPlainText, escapeHtml } from '../common/html';
import { BulkReviewDto, ReviewSubmitDto } from './site.dto';
import { writeSettingsAudit } from './settings-audit';

function fail(code: string, status: HttpStatus = HttpStatus.BAD_REQUEST): never {
  throw new HttpException({ code }, status);
}

interface RawReview {
  id: number;
  name: string;
  rating: number | string;
  comment: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
}

function escapeLike(value: string): string {
  return value.replace(/[!%_]/g, '!$&');
}

@Injectable()
export class ReviewsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  private toAdminView(r: RawReview) {
    return {
      id: Number(r.id),
      name: escapeHtml(r.name),
      rating: Number(r.rating),
      comment: escapeHtml(r.comment),
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async submit(dto: ReviewSubmitDto) {
    // Honeypot: bots that fill hidden fields are rejected without storing anything.
    if (cleanPlainText(dto.honeypot ?? '') !== '' || cleanPlainText(dto.website ?? '') !== '') {
      fail('invalid_review');
    }
    const name = cleanPlainText(dto.name);
    const comment = cleanPlainText(dto.comment, { multiline: true });
    if (name.length < 1 || name.length > 100) fail('invalid_review');
    if (comment.length < 2 || comment.length > 1000) fail('invalid_review');
    if (!Number.isInteger(dto.rating) || dto.rating < 1 || dto.rating > 5) fail('invalid_review');

    try {
      return await this.ds.transaction(async (m) => {
        const repo = m.getRepository(Review);
        const row = repo.create({ name, rating: dto.rating, comment, status: 'pending' });
        await repo.save(row);
        return { ok: true, id: row.id, status: 'pending' };
      });
    } catch (err) {
      if (isUniqueViolation(err)) fail('duplicate_review', HttpStatus.CONFLICT);
      throw err;
    }
  }

  async getPublicReviews() {
    const rows = (await this.ds.query(
      `SELECT "id", "name", "rating", "comment", "created_at"
       FROM "reviews" WHERE "status" = 'confirmed'
       ORDER BY "created_at" DESC, "id" DESC`,
    )) as RawReview[];
    const total = rows.length;
    const sum = rows.reduce((acc, r) => acc + Number(r.rating), 0);
    const average = total ? Math.round((sum / total) * 100) / 100 : 0;
    return {
      reviews: rows.map((r) => ({
        id: Number(r.id),
        name: escapeHtml(r.name),
        rating: Number(r.rating),
        comment: escapeHtml(r.comment),
        createdAt: r.created_at,
      })),
      average_rating: average,
      total_reviews: total,
    };
  }

  async adminList(query: Record<string, unknown>) {
    const rawStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : '';
    let status: string | null = null;
    if (rawStatus && rawStatus !== 'all') {
      if (rawStatus === 'pending') status = 'pending';
      else if (rawStatus === 'confirmed' || rawStatus === 'approved') status = 'confirmed';
      else if (rawStatus === 'hidden') status = 'hidden';
      else fail('bad_status');
    }

    let rating: number | null = null;
    if (query.rating !== undefined && query.rating !== '') {
      const n = Number(query.rating);
      if (!Number.isInteger(n) || n < 1 || n > 5) fail('invalid_review');
      rating = n;
    }

    let q = '';
    if (query.q !== undefined) {
      if (typeof query.q !== 'string' || query.q.length > 100) fail('invalid_review');
      q = cleanPlainText(query.q);
    }

    let from: string | null = null;
    let to: string | null = null;
    if (query.from !== undefined && query.from !== '') {
      if (!isValidDateStr(query.from)) fail('invalid_review');
      from = query.from;
    }
    if (query.to !== undefined && query.to !== '') {
      if (!isValidDateStr(query.to)) fail('invalid_review');
      to = query.to;
    }

    let page = 1;
    if (query.page !== undefined && query.page !== '') {
      const n = Number(query.page);
      if (!Number.isInteger(n) || n < 1) fail('invalid_review');
      page = n;
    }
    let pageSize = 10;
    if (query.pageSize !== undefined && query.pageSize !== '') {
      const n = Number(query.pageSize);
      if (!Number.isInteger(n) || n < 1) fail('invalid_review');
      pageSize = Math.min(n, 100);
    }

    const clauses: string[] = [];
    const params: unknown[] = [];
    if (status) {
      params.push(status);
      clauses.push(`"status" = $${params.length}`);
    }
    if (rating !== null) {
      params.push(rating);
      clauses.push(`"rating" = $${params.length}`);
    }
    if (q) {
      params.push(`%${escapeLike(q)}%`);
      const idx = `$${params.length}`;
      clauses.push(`("name" ILIKE ${idx} ESCAPE '!' OR "comment" ILIKE ${idx} ESCAPE '!')`);
    }
    if (from) {
      params.push(CLINIC_TZ);
      const tz = `$${params.length}`;
      params.push(from);
      clauses.push(`("created_at" AT TIME ZONE ${tz})::date >= $${params.length}::date`);
    }
    if (to) {
      params.push(CLINIC_TZ);
      const tz = `$${params.length}`;
      params.push(to);
      clauses.push(`("created_at" AT TIME ZONE ${tz})::date <= $${params.length}::date`);
    }
    const finalWhere = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const finalParams = params;

    const totalRows = (await this.ds.query(
      `SELECT COUNT(*)::int AS n FROM "reviews" ${finalWhere}`,
      finalParams,
    )) as Array<{ n: number }>;
    const total = Number(totalRows[0]?.n ?? 0);

    const listParams = [...finalParams, pageSize, (page - 1) * pageSize];
    const rows = (await this.ds.query(
      `SELECT "id", "name", "rating", "comment", "status", "created_at", "updated_at"
       FROM "reviews" ${finalWhere}
       ORDER BY "created_at" DESC, "id" DESC
       LIMIT $${finalParams.length + 1} OFFSET $${finalParams.length + 2}`,
      listParams,
    )) as RawReview[];

    const countRows = (await this.ds.query(
      `SELECT "status", COUNT(*)::int AS n FROM "reviews" GROUP BY "status"`,
    )) as Array<{ status: string; n: number }>;
    const counts = { pending: 0, confirmed: 0, hidden: 0 };
    for (const row of countRows) {
      if (row.status === 'pending' || row.status === 'confirmed' || row.status === 'hidden') {
        counts[row.status] = Number(row.n);
      }
    }

    return {
      items: rows.map((r) => this.toAdminView(r)),
      total,
      page,
      pageSize,
      counts: { ...counts, all: counts.pending + counts.confirmed + counts.hidden },
    };
  }

  private async setStatus(userId: number, id: number, status: 'confirmed' | 'hidden') {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Review);
      const row = await repo
        .createQueryBuilder('r')
        .setLock('pessimistic_write')
        .where('r.id = :id', { id })
        .getOne();
      if (!row) fail('review_not_found', HttpStatus.NOT_FOUND);
      const old = { id: row.id, status: row.status };
      row.status = status;
      await repo.save(row);
      await writeSettingsAudit(m, 'reviews', 'UPDATE', old, { id: row.id, status: row.status }, userId);
      return { ok: true, id: row.id, status: row.status };
    });
  }

  approve(userId: number, id: number) {
    return this.setStatus(userId, id, 'confirmed');
  }

  hide(userId: number, id: number) {
    return this.setStatus(userId, id, 'hidden');
  }

  async remove(userId: number, id: number) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Review);
      const row = await repo
        .createQueryBuilder('r')
        .setLock('pessimistic_write')
        .where('r.id = :id', { id })
        .getOne();
      if (!row) fail('review_not_found', HttpStatus.NOT_FOUND);
      const old = { id: row.id, status: row.status, rating: Number(row.rating) };
      await repo.remove(row);
      await writeSettingsAudit(m, 'reviews', 'DELETE', old, null, userId);
      return { ok: true, deleted: id };
    });
  }

  async bulk(userId: number, dto: BulkReviewDto) {
    const ids = [...new Set(dto.ids.map((n) => Number(n)))];
    if (ids.length === 0) fail('invalid_review');
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Review);
      const rows = await repo
        .createQueryBuilder('r')
        .setLock('pessimistic_write')
        .where('r.id IN (:...ids)', { ids })
        .orderBy('r.id', 'ASC')
        .getMany();
      if (rows.length !== ids.length) fail('review_not_found', HttpStatus.NOT_FOUND);

      if (dto.action === 'delete') {
        const old = rows.map((r) => ({ id: r.id, status: r.status, rating: Number(r.rating) }));
        await repo.remove(rows);
        await writeSettingsAudit(m, 'reviews', 'DELETE', old, null, userId);
        return { ok: true, action: 'delete', affected: rows.length };
      }

      const status = dto.action === 'approve' ? 'confirmed' : 'hidden';
      const old = rows.map((r) => ({ id: r.id, status: r.status }));
      for (const row of rows) row.status = status;
      await repo.save(rows);
      const after = rows.map((r) => ({ id: r.id, status: r.status }));
      await writeSettingsAudit(m, 'reviews', 'UPDATE', old, after, userId);
      return { ok: true, action: dto.action, status, affected: rows.length };
    });
  }
}
