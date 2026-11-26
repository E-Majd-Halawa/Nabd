import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Medicine, MedBatch } from '../entities/ops.entities';

import { norm } from '../common/text';
import { today } from '../common/dates';

function identityKey(name: string, strength: string | null, form: string | null): string {
  return `${norm(name)}|${norm(strength || '')}|${norm(form || '')}`;
}

@Injectable()
export class MedicinesService {
  constructor(
    @InjectRepository(Medicine) private readonly medicines: Repository<Medicine>,
    @InjectRepository(MedBatch) private readonly batches: Repository<MedBatch>,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  private async pharmacySettings(): Promise<{ expiryWarnDays: number }> {
    const rows = await this.ds.query<Array<{ value: { expiryWarnDays?: number } }>>(
      `SELECT value FROM app_settings WHERE key = 'pharmacy'`,
    );
    const v = rows?.[0]?.value?.expiryWarnDays;
    return { expiryWarnDays: Number.isInteger(v) && (v as number) > 0 ? (v as number) : 90 };
  }

  async list(params: {
    q?: string;
    active?: string;
    lowStock?: string;
    expiringSoon?: string;
    expired?: string;
    limit?: string;
    cursor?: string;
  }) {
    const settings = await this.pharmacySettings();
    const warnDays = settings.expiryWarnDays;
    const todayStr = today();
    const warnDate = new Date(new Date(todayStr + 'T00:00:00Z').getTime() + warnDays * 86400000).toISOString().slice(0, 10);

    const limit = Math.min(Math.max(Number(params.limit) || 50, 1), 200);
    const conditions: string[] = [];
    const queryParams: unknown[] = [];
    let idx = 1;

    if (params.q) {
      conditions.push(`m.name ILIKE $${idx}`);
      queryParams.push(`%${params.q}%`);
      idx++;
    }
    if (params.active === 'true') conditions.push(`m.active = true`);
    if (params.active === 'false') conditions.push(`m.active = false`);

    // cursor
    let cursorClause = '';
    if (params.cursor) {
      try {
        const raw = Buffer.from(params.cursor, 'base64url').toString('utf8');
        const parsed = JSON.parse(raw) as { id?: unknown };
        if (typeof parsed.id !== 'number' || !Number.isInteger(parsed.id)) throw new Error('bad');
        cursorClause = ` AND m.id > $${idx}`;
        queryParams.push(parsed.id);
        idx++;
      } catch {
        throw new BadRequestException({ code: 'bad_cursor' });
      }
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const extraWhere = cursorClause ? (where ? where + cursorClause : 'WHERE 1=1' + cursorClause) : where;

    const sql = `
      SELECT m.*,
        (m.stock <= m.min_stock) AS "lowStock",
        EXISTS (SELECT 1 FROM med_batches b WHERE b.medicine_id = m.id AND b.qty > 0 AND b.expiry >= $${idx}::date AND b.expiry <= $${idx + 1}::date) AS "expiringSoon",
        EXISTS (SELECT 1 FROM med_batches b WHERE b.medicine_id = m.id AND b.qty > 0 AND b.expiry < $${idx}::date) AS "expired"
      FROM medicines m
      ${extraWhere}
      ORDER BY m.id ASC
      LIMIT $${idx + 2}
    `;
    queryParams.push(todayStr, warnDate, limit + 1);
    const rows = await this.ds.query<Array<Record<string, unknown>>>(sql, queryParams);

    let items = rows.map((r: Record<string, unknown>) => ({
      id: r.id,
      name: r.name,
      strength: r.strength,
      form: r.form,
      price: r.price,
      minStock: r.min_stock,
      allergyKeys: r.allergy_keys,
      active: r.active,
      stock: r.stock,
      identityKey: r.identity_key,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lowStock: r.lowStock === true || r.lowStock === 't',
      expiringSoon: r.expiringSoon === true || r.expiringSoon === 't',
      expired: r.expired === true || r.expired === 't',
    }));

    // apply lowStock/expiringSoon/expired filters in JS (flags already computed)
    if (params.lowStock === 'true') items = items.filter((i: { lowStock: boolean }) => i.lowStock);
    if (params.lowStock === 'false') items = items.filter((i: { lowStock: boolean }) => !i.lowStock);
    if (params.expiringSoon === 'true') items = items.filter((i: { expiringSoon: boolean }) => i.expiringSoon);
    if (params.expiringSoon === 'false') items = items.filter((i: { expiringSoon: boolean }) => !i.expiringSoon);
    if (params.expired === 'true') items = items.filter((i: { expired: boolean }) => i.expired);
    if (params.expired === 'false') items = items.filter((i: { expired: boolean }) => !i.expired);

    const hasMore = items.length > limit;
    const page = hasMore ? items.slice(0, limit) : items;
    const last = page.length ? page[page.length - 1] : null;
    const nextCursor = hasMore && last ? Buffer.from(JSON.stringify({ id: last.id })).toString('base64url') : null;

    return { items: page, nextCursor };
  }

  async summary() {
    const settings = await this.pharmacySettings();
    const warnDays = settings.expiryWarnDays;
    const todayStr = today();
    const warnDate = new Date(new Date(todayStr + 'T00:00:00Z').getTime() + warnDays * 86400000).toISOString().slice(0, 10);

    const rows = await this.ds.query<Array<{ total: string; active: string; lowstock: string; expiringssoon: string; expired: string }>>(
      `
      SELECT
        (SELECT count(*) FROM medicines) AS total,
        (SELECT count(*) FROM medicines WHERE active = true) AS active,
        (SELECT count(*) FROM medicines m WHERE m.active = true AND m.stock <= m.min_stock) AS lowstock,
        (SELECT count(*) FROM medicines m WHERE m.active = true AND EXISTS (SELECT 1 FROM med_batches b WHERE b.medicine_id = m.id AND b.qty > 0 AND b.expiry >= $1::date AND b.expiry <= $2::date)) AS expiringssoon,
        (SELECT count(*) FROM medicines m WHERE m.active = true AND EXISTS (SELECT 1 FROM med_batches b WHERE b.medicine_id = m.id AND b.qty > 0 AND b.expiry < $1::date)) AS expired
    `,
      [todayStr, warnDate],
    );
    const r = rows[0];
    return {
      total: Number(r.total),
      active: Number(r.active),
      lowStock: Number(r.lowstock),
      expiringSoon: Number(r.expiringssoon),
      expired: Number(r.expired),
    };
  }

  async create(dto: Record<string, unknown>) {
    const d = dto as {
      name?: string;
      strength?: string;
      form?: string;
      price?: number;
      minStock?: number;
      allergyKeys?: string;
      active?: boolean;
    };
    const name = (d.name || '').trim();
    if (!name) throw new BadRequestException({ code: 'bad_name' });
    const strength = d.strength ? d.strength.trim() : null;
    const form = d.form ? d.form.trim() : null;
    const price = d.price !== undefined ? Math.round(Number(d.price) * 100) / 100 : 0;
    if (price < 0 || price > 100000) throw new BadRequestException({ code: 'bad_price' });
    const minStock = d.minStock !== undefined ? Number(d.minStock) : 0;
    if (!Number.isInteger(minStock) || minStock < 0) throw new BadRequestException({ code: 'bad_min_stock' });
    const allergyKeys = (d.allergyKeys || '').trim();
    const active = d.active !== undefined ? !!d.active : true;
    const key = identityKey(name, strength, form);

    // uniqueness check for active
    if (active) {
      const existing = await this.medicines.findOne({ where: { identityKey: key, active: true } });
      if (existing) throw new ConflictException({ code: 'medicine_exists' });
    }

    const med = this.medicines.create({
      name,
      strength,
      form,
      price: price.toFixed(2),
      minStock,
      allergyKeys,
      active,
      stock: 0,
      identityKey: key,
    });
    return await this.medicines.save(med);
  }

  async update(id: number, dto: Record<string, unknown>) {
    const d = dto as {
      name?: string;
      strength?: string;
      form?: string;
      price?: number;
      minStock?: number;
      allergyKeys?: string;
      active?: boolean;
    };
    const med = await this.medicines.findOne({ where: { id } });
    if (!med) throw new NotFoundException();
    const oldPrice = Number(med.price);

    if (d.name !== undefined) med.name = d.name.trim();
    if (d.strength !== undefined) med.strength = d.strength.trim();
    if (d.form !== undefined) med.form = d.form.trim();
    if (d.price !== undefined) {
      const price = Math.round(Number(d.price) * 100) / 100;
      if (price < 0 || price > 100000) throw new BadRequestException({ code: 'bad_price' });
      med.price = price.toFixed(2);
    }
    if (d.minStock !== undefined) {
      const ms = Number(d.minStock);
      if (!Number.isInteger(ms) || ms < 0) throw new BadRequestException({ code: 'bad_min_stock' });
      med.minStock = ms;
    }
    if (d.allergyKeys !== undefined) med.allergyKeys = d.allergyKeys.trim();
    if (d.active !== undefined) med.active = !!d.active;

    const newKey = identityKey(med.name, med.strength, med.form);

    // uniqueness check if active
    if (med.active) {
      const existing = await this.medicines.findOne({ where: { identityKey: newKey, active: true } });
      if (existing && existing.id !== med.id) throw new ConflictException({ code: 'medicine_exists' });
    }

    med.identityKey = newKey;

    // audit price change
    const newPrice = Number(med.price);
    if (d.price !== undefined && newPrice !== oldPrice) {
      // best-effort log (no audit table)
      // eslint-disable-next-line no-console
      console.log(`medicine.price.update id=${id} old=${oldPrice} new=${newPrice}`);
    }

    return await this.medicines.save(med);
  }
}
