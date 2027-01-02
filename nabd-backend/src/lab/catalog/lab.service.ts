import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { LabTest } from './labtest.entity';
import { norm } from '../../common/text';
import { Logger } from '@nestjs/common';

@Injectable()
export class LabCatalogService {
  private readonly logger = new Logger(LabCatalogService.name);

  constructor(
    @InjectRepository(LabTest) private readonly repo: Repository<LabTest>,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  identityKey(name: string, category: string): string {
    return `${norm(name)}|${norm(category)}`;
  }

  private validate(
    dto: {
      name?: unknown;
      category?: unknown;
      kind?: unknown;
      unit?: unknown;
      low?: unknown;
      high?: unknown;
      price?: unknown;
      active?: unknown;
    },
    forCreate: boolean,
  ) {
    const out: Partial<LabTest> = {};
    if (dto.name !== undefined) {
      if (typeof dto.name !== 'string' || !dto.name.trim()) throw new BadRequestException({ code: 'validation_failed' });
      out.name = dto.name.trim();
      if (out.name.length > 200) throw new BadRequestException({ code: 'validation_failed' });
    } else if (forCreate) throw new BadRequestException({ code: 'validation_failed' });

    if (dto.category !== undefined) {
      if (typeof dto.category !== 'string' || !dto.category.trim()) throw new BadRequestException({ code: 'validation_failed' });
      out.category = dto.category.trim();
      if (out.category.length > 100) throw new BadRequestException({ code: 'validation_failed' });
    } else if (forCreate) throw new BadRequestException({ code: 'validation_failed' });

    if (dto.kind !== undefined) {
      if (dto.kind !== 'number' && dto.kind !== 'text') throw new BadRequestException({ code: 'validation_failed' });
      out.kind = dto.kind;
    } else if (forCreate) throw new BadRequestException({ code: 'validation_failed' });

    if (dto.unit !== undefined) {
      const u = dto.unit;
      if (u === null || u === '') out.unit = null;
      else if (typeof u === 'string') out.unit = u.trim();
      else if (typeof u === 'number' || typeof u === 'boolean') out.unit = String(u).trim();
      else out.unit = null;
    }

    if (dto.active !== undefined) out.active = !!dto.active;

    if (dto.price !== undefined) {
      const p = Number(dto.price);
      if (!Number.isFinite(p) || p < 0 || p > 100000) throw new BadRequestException({ code: 'validation_failed' });
      out.price = p.toFixed(2);
    }

    // bounds handling: only for 'number' kind
    if (dto.low !== undefined || dto.high !== undefined) {
      // determine kind from existing if not provided
    }
    // We'll resolve kind below after merge; for now store raw
    if (dto.low !== undefined) {
      const l = dto.low;
      if (l === null || l === '') out.low = null;
      else if (typeof l === 'string') out.low = l.trim();
      else if (typeof l === 'number' || typeof l === 'boolean') out.low = String(l).trim();
      else out.low = null;
    }
    if (dto.high !== undefined) {
      const h = dto.high;
      if (h === null || h === '') out.high = null;
      else if (typeof h === 'string') out.high = h.trim();
      else if (typeof h === 'number' || typeof h === 'boolean') out.high = String(h).trim();
      else out.high = null;
    }

    return out;
  }

  async list(q?: string, category?: string, active?: string, cursor?: string, limit?: string) {
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const params: unknown[] = [];
    const where: string[] = [];
    if (q) {
      where.push(`(name ILIKE $${params.length + 1} OR category ILIKE $${params.length + 1})`);
      params.push(`%${q}%`);
    }
    if (category) {
      where.push(`category = $${params.length + 1}`);
      params.push(category);
    }
    if (active !== undefined && active !== '') {
      where.push(`active = $${params.length + 1}`);
      params.push(active === 'true');
    }
    let cursorClause = '';
    if (cursor) {
      try {
        const raw = Buffer.from(cursor, 'base64url').toString('utf8');
        const parsed = JSON.parse(raw) as { id?: unknown };
        if (typeof parsed.id !== 'number') throw new Error('bad');
        cursorClause = ` AND id > $${params.length + 1}`;
        params.push(parsed.id);
      } catch {
        throw new BadRequestException({ code: 'bad_cursor' });
      }
    }
    params.push(lim + 1);
    const idx = params.length;
    const whereStr = (where.length ? where.join(' AND ') : 'TRUE') + (cursorClause || '');
    const finalWhere = 'WHERE ' + whereStr;
    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT * FROM lab_tests ${finalWhere} ORDER BY id ASC LIMIT $${idx}`,
      params,
    );
    const hasMore = rows.length > lim;
    const items = hasMore ? rows.slice(0, lim) : rows;
    const last = items.length ? (items[items.length - 1] as { id: number }) : null;
    const nextCursor = hasMore && last ? Buffer.from(JSON.stringify({ id: last.id })).toString('base64url') : null;
    return { items, nextCursor };
  }

  async create(dto: Record<string, unknown>) {
    const data = this.validate(dto, true);
    // resolve kind for bounds validation
    const kind = data.kind as 'number' | 'text';
    if (kind === 'number') {
      const low = data.low ?? null;
      const high = data.high ?? null;
      if (low === null || high === null) throw new BadRequestException({ code: 'validation_failed' });
      if (!/^-?\d+(\.\d+)?$/.test(low) || !/^-?\d+(\.\d+)?$/.test(high)) throw new BadRequestException({ code: 'validation_failed' });
      if (Number(low) > Number(high)) throw new BadRequestException({ code: 'validation_failed' });
    } else {
      data.low = null;
      data.high = null;
    }
    if (data.price === undefined) data.price = '0.00';

    const name = data.name as string;
    const category = data.category as string;
    const ik = this.identityKey(name, category);
    const existing = await this.repo.findOne({ where: { identityKey: ik, active: true } });
    if (existing) throw new ConflictException({ code: 'lab_test_exists' });

    try {
      const saved = await this.repo.save(this.repo.create({ ...data, identityKey: ik, active: data.active ?? true }));
      return saved;
    } catch (err) {
      // unique violation
      if ((err as { code?: string })?.code === '23505') throw new ConflictException({ code: 'lab_test_exists' });
      throw err;
    }
  }

  async update(id: number, dto: Record<string, unknown>) {
    const existing = await this.repo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException();
    const oldPrice = Number(existing.price);
    const oldLow = existing.low;
    const oldHigh = existing.high;

    const data = this.validate(dto, false);
    const kind = data.kind ?? existing.kind;

    // bounds handling
    const newLow = data.low !== undefined ? data.low : existing.low;
    const newHigh = data.high !== undefined ? data.high : existing.high;
    if (kind === 'number') {
      if (newLow === null || newHigh === null) throw new BadRequestException({ code: 'validation_failed' });
      if (!/^-?\d+(\.\d+)?$/.test(newLow) || !/^-?\d+(\.\d+)?$/.test(newHigh)) throw new BadRequestException({ code: 'validation_failed' });
      if (Number(newLow) > Number(newHigh)) throw new BadRequestException({ code: 'validation_failed' });
    } else {
      data.low = null;
      data.high = null;
    }

    if (data.name !== undefined || data.category !== undefined) {
      const newName = (data.name as string) ?? existing.name;
      const newCat = (data.category as string) ?? existing.category;
      const newIk = this.identityKey(newName, newCat);
      if (newIk !== existing.identityKey) {
        const dup = await this.repo.findOne({ where: { identityKey: newIk, active: true } });
        if (dup && dup.id !== id) throw new ConflictException({ code: 'lab_test_exists' });
        existing.identityKey = newIk;
      }
    }

    if (data.name !== undefined) existing.name = data.name;
    if (data.category !== undefined) existing.category = data.category;
    if (data.kind !== undefined) existing.kind = data.kind;
    if (data.unit !== undefined) existing.unit = data.unit;
    if (data.low !== undefined) existing.low = data.low;
    if (data.high !== undefined) existing.high = data.high;
    if (data.price !== undefined) existing.price = data.price;
    if (data.active !== undefined) existing.active = data.active;

    // audit
    const newPrice = Number(existing.price);
    if (dto.price !== undefined && newPrice !== oldPrice) {
      this.logger.log(`labtest.price.update id=${id} old=${oldPrice} new=${newPrice}`);
    }
    if (dto.low !== undefined || dto.high !== undefined) {
      if (oldLow !== existing.low || oldHigh !== existing.high) {
        this.logger.log(`labtest.range.update id=${id} old=${oldLow}-${oldHigh} new=${existing.low}-${existing.high}`);
      }
    }

    try {
      return await this.repo.save(existing);
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') throw new ConflictException({ code: 'lab_test_exists' });
      throw err;
    }
  }

  async catalog() {
    const rows = await this.repo.find({ where: { active: true }, order: { id: 'ASC' } });
    return rows.map((r) => ({ id: r.id, name: r.name, category: r.category, unit: r.unit, kind: r.kind, price: r.price }));
  }

  async remove(id: number) {
    const t = await this.repo.findOne({ where: { id } });
    if (!t) throw new NotFoundException();
    t.active = false;
    await this.repo.save(t);
    return { ok: true, deactivated: true, id };
  }
}
