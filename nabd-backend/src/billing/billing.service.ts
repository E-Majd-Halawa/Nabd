import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { Invoice, InvoiceLine, Patient, Payment, Visit } from '../entities/clinical.entities';
import { InvoicesService } from './invoices.service';
import { IdempotencyService } from '../common/idempotency/idempotency.service';

const round2 = (n: number): number => Math.round(n * 100) / 100;
const money = (n: number): string => round2(n).toFixed(2);

export type InvoiceWithBalance = Invoice & { paid: string; remaining: string };

@Injectable()
export class BillingService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    private readonly invoicesSvc: InvoicesService,
    private readonly idempotency: IdempotencyService,
  ) {}

  private balance(inv: Invoice, paid: number): InvoiceWithBalance {
    const remaining = round2(Math.max(0, Number(inv.total) - Number(inv.discount) - Number(inv.refunded) - paid));
    return { ...inv, paid: money(paid), remaining: money(remaining) };
  }

  async list(): Promise<InvoiceWithBalance[]> {
    const items = await this.invoices.find({ order: { id: 'ASC' }, take: 200 });
    if (items.length === 0) return [];
    const sums = await this.ds.query<Array<{ invoice_id: number; s: string }>>(
      `SELECT invoice_id, COALESCE(SUM(amount), 0)::numeric AS s
         FROM payments
        WHERE invoice_id = ANY($1::int[])
        GROUP BY invoice_id`,
      [items.map((i) => i.id)],
    );
    const paidById = new Map(sums.map((r) => [Number(r.invoice_id), Number(r.s)]));
    return items.map((inv) => this.balance(inv, paidById.get(inv.id) ?? 0));
  }

  async create(body: { patientId?: unknown; visitId?: unknown; items?: unknown }, _user: unknown) {
    const patientId = Number(body?.patientId);
    if (!Number.isInteger(patientId) || patientId <= 0) throw new BadRequestException({ code: 'validation_failed' });

    const patient = await this.ds.getRepository(Patient).findOne({ where: { id: patientId } });
    if (!patient) throw new NotFoundException();

    let visitId: number | null = null;
    if (body?.visitId !== undefined && body?.visitId !== null && body?.visitId !== '') {
      visitId = Number(body.visitId);
      if (!Number.isInteger(visitId) || visitId <= 0) throw new BadRequestException({ code: 'validation_failed' });
      const visit = await this.ds.getRepository(Visit).findOne({ where: { id: visitId } });
      if (!visit) throw new NotFoundException();
    }

    const rawItems = body?.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 50)
      throw new BadRequestException({ code: 'validation_failed' });

    const items: Array<{ name: string; price: number; qty: number }> = [];
    for (const it of rawItems) {
      if (typeof it !== 'object' || it === null) throw new BadRequestException({ code: 'validation_failed' });
      const name = typeof (it as { name?: unknown }).name === 'string' ? (it as { name: string }).name.trim() : '';
      if (name.length < 1 || name.length > 120) throw new BadRequestException({ code: 'validation_failed' });
      const price = Number((it as { price?: unknown }).price);
      if (!Number.isFinite(price) || price < 0 || price > 1000000) throw new BadRequestException({ code: 'validation_failed' });
      const qty = Number((it as { qty?: unknown }).qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 999) throw new BadRequestException({ code: 'validation_failed' });
      items.push({ name, price: Math.round(price * 100) / 100, qty });
    }

    // uniqueness check
    if (visitId) {
      const existing = await this.ds.getRepository(Invoice).findOne({ where: { visitId } });
      if (existing) throw new ConflictException({ code: 'invoice_exists_for_visit' });
    }

    try {
      const saved = await this.ds.transaction(async (manager) => {
        const invRepo = manager.getRepository(Invoice);
        const inv = invRepo.create({
          patientId,
          visitId,
          total: '0.00',
          sum: '0.00',
          net: '0.00',
          discount: '0.00',
          refunded: '0.00',
          situation: 'مفتوحة',
          version: 1,
        });
        const savedInv = await invRepo.save(inv);

        const lineRepo = manager.getRepository(InvoiceLine);
        let sum = 0;
        for (const it of items) {
          const lineTotal = Math.round(it.price * it.qty * 100) / 100;
          sum = Math.round((sum + lineTotal) * 100) / 100;
          await lineRepo.save(
            lineRepo.create({
              invoiceId: savedInv.id,
              src: 'manual',
              description: it.name,
              qty: it.qty,
              price: it.price.toFixed(2),
              total: lineTotal.toFixed(2),
            }),
          );
        }
        savedInv.total = sum.toFixed(2);
        savedInv.sum = sum.toFixed(2);
        savedInv.net = sum.toFixed(2);
        savedInv.version = 2;
        await invRepo.save(savedInv);
        return savedInv;
      });
      return saved;
    } catch (e: unknown) {
      const err = e as { code?: string };
      if (err?.code === '23505') throw new ConflictException({ code: 'invoice_exists_for_visit' });
      throw e;
    }
  }

  async recalc(invoiceId: number) {
    const saved = await this.ds.transaction(async (manager) => {
      const invRepo = manager.getRepository(Invoice);
      const inv = await invRepo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id = :id', { id: invoiceId }).getOne();
      if (!inv) throw new NotFoundException();
      if (inv.situation === 'مغلقة') throw new ConflictException({ code: 'invoice_closed' });

      const visitLines: Array<{ description: string | null; qty: number; price: number; total: number }> = [];
      const rxLines: Array<{ description: string | null; qty: number; price: number; total: number }> = [];
      const labLines: Array<{ description: string | null; qty: number; price: number; total: number }> = [];

      if (inv.visitId) {
        // visit fee
        const brandRows = await manager.query<Array<{ value: Record<string, unknown> }>>(
          `SELECT value FROM app_settings WHERE key = 'billing'`,
        );
        const visitServiceId = brandRows?.[0]?.value?.visitServiceId;
        if (Number.isInteger(visitServiceId) && (visitServiceId as number) > 0) {
          const svcRows = await manager.query<Array<{ name: string; price: string }>>(`SELECT name, price FROM services WHERE id = $1`, [
            visitServiceId,
          ]);
          if (svcRows?.[0]) {
            const price = Number(svcRows[0].price);
            visitLines.push({ description: svcRows[0].name, qty: 1, price, total: price });
          }
        }

        // dispensed rx
        const rxRows = await manager.query<Array<{ items: unknown }>>(`SELECT items FROM prescriptions WHERE visit_id = $1`, [inv.visitId]);
        for (const r of rxRows || []) {
          const items = Array.isArray(r.items) ? (r.items as Array<Record<string, unknown>>) : [];
          for (const it of items) {
            const dispensed = Number(it.dispensed ?? 0);
            if (dispensed > 0) {
              const price = Number(it.price ?? 0);
              const name = typeof it.name === 'string' ? it.name : '';
              rxLines.push({ description: name, qty: dispensed, price, total: Math.round(price * dispensed * 100) / 100 });
            }
          }
        }

        // non-cancelled lab
        const labRows = await manager.query<Array<{ items: unknown; status: string }>>(
          `SELECT items, status FROM lab_requests WHERE visit_id = $1`,
          [inv.visitId],
        );
        for (const r of labRows || []) {
          if (r.status === 'ملغى') continue;
          const items = Array.isArray(r.items) ? (r.items as Array<Record<string, unknown>>) : [];
          for (const it of items) {
            const price = Number(it.price ?? 0);
            const name = typeof it.name === 'string' ? it.name : '';
            labLines.push({ description: name, qty: 1, price, total: price });
          }
        }
      }

      await this.invoicesSvc.rebuildAutoLines(
        manager,
        inv.visitId ?? 0,
        'visit',
        visitLines.map((l) => ({ description: l.description, qty: l.qty, price: l.price, total: l.total })),
      );
      // rebuildAutoLines needs visitId; if null skip (handled by passing 0 -> no invoice found, no-op)
      if (inv.visitId) {
        await this.invoicesSvc.rebuildAutoLines(
          manager,
          inv.visitId,
          'rx',
          rxLines.map((l) => ({ description: l.description, qty: l.qty, price: l.price, total: l.total })),
        );
        await this.invoicesSvc.rebuildAutoLines(
          manager,
          inv.visitId,
          'lab',
          labLines.map((l) => ({ description: l.description, qty: l.qty, price: l.price, total: l.total })),
        );
      } else {
        inv.version = (inv.version || 1) + 1;
        await invRepo.save(inv);
      }

      const refreshed = await invRepo.findOne({ where: { id: invoiceId } });
      return refreshed ?? inv;
    });
    return saved;
  }

  async patchItems(invoiceId: number, body: { items?: unknown; version?: unknown }) {
    const version = Number(body?.version);
    const rawItems = body?.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 50)
      throw new BadRequestException({ code: 'validation_failed' });
    const items: Array<{ name: string; price: number; qty: number }> = [];
    for (const it of rawItems) {
      if (typeof it !== 'object' || it === null) throw new BadRequestException({ code: 'validation_failed' });
      const name = typeof (it as { name?: unknown }).name === 'string' ? (it as { name: string }).name.trim() : '';
      if (name.length < 1 || name.length > 120) throw new BadRequestException({ code: 'validation_failed' });
      const price = Number((it as { price?: unknown }).price);
      if (!Number.isFinite(price) || price < 0 || price > 1000000) throw new BadRequestException({ code: 'validation_failed' });
      const qty = Number((it as { qty?: unknown }).qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 999) throw new BadRequestException({ code: 'validation_failed' });
      items.push({ name, price: Math.round(price * 100) / 100, qty });
    }

    const saved = await this.ds.transaction(async (manager) => {
      const invRepo = manager.getRepository(Invoice);
      const inv = await invRepo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id = :id', { id: invoiceId }).getOne();
      if (!inv) throw new NotFoundException();
      if (inv.situation === 'مغلقة') throw new ConflictException({ code: 'invoice_closed' });
      if (Number.isFinite(version) && version !== inv.version) throw new ConflictException({ code: 'stale', current: inv.version });

      // remove manual lines
      await manager.query(`DELETE FROM invoice_lines WHERE invoice_id = $1 AND src = 'manual'`, [inv.id]);
      let sumManual = 0;
      for (const it of items) {
        const lineTotal = Math.round(it.price * it.qty * 100) / 100;
        await manager.query(
          `INSERT INTO invoice_lines (invoice_id, src, description, qty, price, total) VALUES ($1, 'manual', $2, $3, $4, $5)`,
          [inv.id, it.name, it.qty, it.price.toFixed(2), lineTotal.toFixed(2)],
        );
        sumManual = Math.round((sumManual + lineTotal) * 100) / 100;
      }

      // recompute totals from all lines
      const allRows = await manager.query<Array<{ total: string }>>(`SELECT total FROM invoice_lines WHERE invoice_id = $1`, [inv.id]);
      const total = allRows.reduce((acc, r) => Math.round((acc + Number(r.total)) * 100) / 100, 0);
      inv.total = total.toFixed(2);
      inv.sum = total.toFixed(2);
      // net = sum - discount
      inv.net = (Math.round((total - Number(inv.discount)) * 100) / 100).toFixed(2);
      inv.version = (inv.version || 1) + 1;
      await invRepo.save(inv);
      return inv;
    });
    return saved;
  }

  async pay(
    invoiceId: number,
    amount: number,
    userId: number = 0,
    idempotencyKey?: string,
    method?: unknown,
    note?: unknown,
  ): Promise<InvoiceWithBalance> {
    const amountCents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(amount) || amountCents <= 0 || amountCents > 100_000_000) {
      throw new BadRequestException({ code: 'validation_failed' });
    }
    const amountRounded = round2(amountCents / 100);
    const paymentMethod = typeof method === 'string' && method.trim() ? method.trim().slice(0, 64) : 'نقد';
    const paymentNote = typeof note === 'string' && note.trim() ? note.trim().slice(0, 255) : null;

    const doWork = async (m: EntityManager): Promise<InvoiceWithBalance> => {
      const repo = m.getRepository(Invoice);
      const inv = await repo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id = :id', { id: invoiceId }).getOne();
      if (!inv) throw new NotFoundException();
      if (inv.situation === 'مغلقة' || inv.situation === 'ملغية') {
        throw new ConflictException({ code: 'invoice_closed' });
      }

      let patientId = inv.patientId;
      if (!patientId && inv.visitId) {
        const visit = await m.getRepository(Visit).findOne({ where: { id: inv.visitId } });
        patientId = visit?.patientId ?? null;
      }

      const paymentRepo = m.getRepository(Payment);
      await paymentRepo.save(
        paymentRepo.create({
          invoiceId: inv.id,
          patientId,
          userId: userId > 0 ? userId : null,
          amount: amountRounded.toFixed(2),
          method: paymentMethod,
          note: paymentNote,
        }),
      );

      // `total`/`sum`/`net` stay the invoice amounts; payments are a separate ledger.
      const paidRow = await m.query<Array<{ s: string }>>(
        `SELECT COALESCE(SUM(amount), 0)::numeric AS s FROM payments WHERE invoice_id = $1`,
        [inv.id],
      );
      const paid = round2(Number(paidRow?.[0]?.s ?? 0));
      inv.version = (inv.version || 1) + 1;
      await repo.save(inv);
      return this.balance(inv, paid);
    };

    if (idempotencyKey) {
      const validated = this.idempotency.validateKey(idempotencyKey);
      const result = await this.ds.transaction(async (m) => {
        return this.idempotency.run(
          m,
          { key: validated, endpoint: 'POST /invoices/:id/payments', userId, payload: { invoiceId, amount: amountRounded } },
          async () => {
            const inv = await doWork(m);
            return { status: 200, body: inv };
          },
        );
      });
      return result.body as InvoiceWithBalance;
    }
    return this.ds.transaction(async (m) => doWork(m));
  }
}
