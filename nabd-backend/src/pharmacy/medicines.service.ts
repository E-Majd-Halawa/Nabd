import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { Medicine, MedBatch, StockMovement } from '../entities/ops.entities';

import { norm } from '../common/text';
import { today } from '../common/dates';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { isUniqueViolation } from '../common/db-errors';

function identityKey(name: string, strength: string | null, form: string | null): string {
  return `${norm(name)}|${norm(strength || '')}|${norm(form || '')}`;
}

@Injectable()
export class MedicinesService {
  constructor(
    @InjectRepository(Medicine) private readonly medicines: Repository<Medicine>,
    @InjectRepository(MedBatch) private readonly batches: Repository<MedBatch>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly idempotency: IdempotencyService,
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
    if (Object.prototype.hasOwnProperty.call(dto, 'stock')) {
      throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'stock' }] });
    }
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
    if (!name || name.length > 200) throw new BadRequestException({ code: 'bad_name' });
    const strength = d.strength ? d.strength.trim() : null;
    const form = d.form ? d.form.trim() : null;
    if (strength && strength.length > 60) throw new BadRequestException({ code: 'bad_name' });
    if (form && form.length > 60) throw new BadRequestException({ code: 'bad_name' });
    const price = d.price !== undefined ? Math.round(Number(d.price) * 100) / 100 : 0;
    if (!Number.isFinite(price) || price < 0 || price > 100000) throw new BadRequestException({ code: 'bad_price' });
    const minStock = d.minStock !== undefined ? Number(d.minStock) : 0;
    if (!Number.isInteger(minStock) || minStock < 0) throw new BadRequestException({ code: 'bad_min_stock' });
    const allergyKeys = (d.allergyKeys || '').trim();
    if (allergyKeys.length > 500) throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'allergyKeys' }] });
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
    try {
      return await this.medicines.save(med);
    } catch (err) {
      // The partial unique index is the real guard against concurrent creates.
      if (isUniqueViolation(err)) throw new ConflictException({ code: 'medicine_exists' });
      throw err;
    }
  }

  async update(id: number, dto: Record<string, unknown>) {
    if (Object.prototype.hasOwnProperty.call(dto, 'stock')) {
      throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'stock' }] });
    }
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

    if (d.name !== undefined) {
      const name = d.name.trim();
      if (!name || name.length > 200) throw new BadRequestException({ code: 'bad_name' });
      med.name = name;
    }
    if (d.strength !== undefined) {
      const strength = d.strength.trim();
      if (strength.length > 60) throw new BadRequestException({ code: 'bad_name' });
      med.strength = strength;
    }
    if (d.form !== undefined) {
      const form = d.form.trim();
      if (form.length > 60) throw new BadRequestException({ code: 'bad_name' });
      med.form = form;
    }
    if (d.price !== undefined) {
      const price = Math.round(Number(d.price) * 100) / 100;
      if (!Number.isFinite(price) || price < 0 || price > 100000) throw new BadRequestException({ code: 'bad_price' });
      med.price = price.toFixed(2);
    }
    if (d.minStock !== undefined) {
      const ms = Number(d.minStock);
      if (!Number.isInteger(ms) || ms < 0) throw new BadRequestException({ code: 'bad_min_stock' });
      med.minStock = ms;
    }
    if (d.allergyKeys !== undefined) {
      const keys = d.allergyKeys.trim();
      if (keys.length > 500) throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'allergyKeys' }] });
      med.allergyKeys = keys;
    }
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

    try {
      return await this.medicines.save(med);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException({ code: 'medicine_exists' });
      throw err;
    }
  }

  async receiveBatch(
    medicineId: number,
    body: { lot: string; expiry: string; qty: number; note?: string },
    userId: number,
    idempotencyKey?: string,
  ) {
    const lot = typeof body?.lot === 'string' ? body.lot.trim() : '';
    const expiry = body?.expiry;
    const qty = Number(body?.qty);
    const note = typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : null;
    const todayStr = today();
    if (!lot || lot.length > 60) throw new BadRequestException({ code: 'bad_lot' });
    const validDate =
      typeof expiry === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(expiry) &&
      new Date(expiry + 'T00:00:00Z').toISOString().slice(0, 10) === expiry;
    if (!validDate || expiry <= todayStr) throw new BadRequestException({ code: 'expired_batch' });
    if (note && note.length > 500) throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'note' }] });
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) throw new BadRequestException({ code: 'bad_qty' });

    const doWork = async (manager: EntityManager) => {
      const medRepo = manager.getRepository(Medicine);
      const batchRepo = manager.getRepository(MedBatch);
      const movRepo = manager.getRepository(StockMovement);

      const med = await medRepo.findOne({ where: { id: medicineId }, lock: { mode: 'pessimistic_write' } });
      if (!med) throw new NotFoundException();
      if (!med.active) throw new ConflictException({ code: 'medicine_inactive' });

      // Atomic upsert on the natural key (unique index uq_med_batch_lot): the
      // medicine row is locked above, so the merge is serialized per medicine.
      const inserted = await manager.query<Array<{ id: number }>>(
        `INSERT INTO med_batches (medicine_id, lot, expiry, qty, note)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (medicine_id, lot, expiry)
         DO UPDATE SET qty = med_batches.qty + EXCLUDED.qty
         RETURNING id`,
        [medicineId, lot, expiry, qty, note],
      );
      const batch = await batchRepo.findOneByOrFail({ id: inserted[0].id });

      await movRepo.save(movRepo.create({ medicineId, batchId: batch.id, kind: 'receive', qty, refId: batch.id, userId }));

      // recompute stock
      const sumRow = await manager.query<Array<{ s: string }>>(
        `SELECT COALESCE(SUM(qty),0)::text AS s FROM med_batches WHERE medicine_id = $1`,
        [medicineId],
      );
      med.stock = Number(sumRow?.[0]?.s ?? 0);
      await medRepo.save(med);

      return { medicine: med, batch };
    };

    if (idempotencyKey) {
      const validated = this.idempotency.validateKey(idempotencyKey);
      const result = await this.ds.transaction(async (manager) => {
        return this.idempotency.run(
          manager,
          { key: validated, endpoint: `POST /medicines/${medicineId}/batches`, userId, payload: body },
          async () => {
            const r = await doWork(manager);
            return { status: 201, body: r };
          },
        );
      });
      return { status: result.status, body: result.body };
    }

    const body201 = await this.ds.transaction(async (manager) => doWork(manager));
    return { status: 201, body: body201 };
  }

  async listBatches(medicineId: number) {
    const med = await this.medicines.findOne({ where: { id: medicineId } });
    if (!med) throw new NotFoundException();
    const batches = await this.batches.find({ where: { medicineId }, order: { expiry: 'ASC', id: 'ASC' } });
    const todayStr = today();
    return batches
      .map((b) => ({
        id: b.id,
        lot: b.lot,
        expiry: b.expiry,
        qty: b.qty,
        note: b.note,
        createdAt: b.createdAt,
        expired: b.qty > 0 && b.expiry < todayStr,
      }))
      .sort((a, b) => {
        if (a.qty === 0 && b.qty !== 0) return 1;
        if (a.qty !== 0 && b.qty === 0) return -1;
        return a.expiry.localeCompare(b.expiry) || a.id - b.id;
      });
  }

  async listMovements(medicineId: number, limit?: string, cursor?: string) {
    const med = await this.medicines.findOne({ where: { id: medicineId } });
    if (!med) throw new NotFoundException();
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const params: unknown[] = [medicineId];
    let cursorClause = '';
    if (cursor) {
      try {
        const raw = Buffer.from(cursor, 'base64url').toString('utf8');
        const parsed = JSON.parse(raw) as { id?: unknown };
        if (typeof parsed.id !== 'number') throw new Error('bad');
        cursorClause = ' AND id < $2';
        params.push(parsed.id);
      } catch {
        throw new BadRequestException({ code: 'bad_cursor' });
      }
    }
    params.push(lim + 1);
    const idx = params.length;
    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT * FROM stock_movements WHERE medicine_id = $1 ${cursorClause} ORDER BY id DESC LIMIT $${idx}`,
      params,
    );
    const hasMore = rows.length > lim;
    const items = hasMore ? rows.slice(0, lim) : rows;
    const last = items.length ? (items[items.length - 1] as { id: number }) : null;
    const nextCursor = hasMore && last ? Buffer.from(JSON.stringify({ id: last.id })).toString('base64url') : null;
    return { items, nextCursor };
  }
}
