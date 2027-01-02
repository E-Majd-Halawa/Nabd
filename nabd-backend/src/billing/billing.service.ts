import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { textOf } from '../common/text';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { Invoice, InvoiceLine, Patient, Payment, Visit } from '../entities/clinical.entities';
import { Refund, Expense, CashClose } from './finance.entities';
import { today } from '../common/dates';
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

  async list() {
    return this.listEnriched();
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
      const agg = await this.invoiceMoney(m, inv.id);
      inv.refunded = money(agg.returned);
      const paid = agg.paidNet;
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

  // ---------- Panel finance (D2): payments / refunds / expenses / cash closes ----------
  // Money model (matches frontend finance.js):
  //   paidNet  = SUM(non-void payments) - SUM(refund cash)
  //   returned = SUM(refund line value)   (stored mirrored on invoices.refunded)
  //   remaining = total - discount - returned - paidNet   (floored at 0)
  private async invoiceMoney(m: EntityManager, invoiceId: number) {
    const rows = await m.query<Array<{ paid: string; cash: string; returned: string }>>(
      `SELECT
         (SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id=$1 AND is_void=false) AS paid,
         (SELECT COALESCE(SUM(amount),0) FROM refunds WHERE invoice_id=$1) AS cash,
         (SELECT COALESCE(SUM(value),0) FROM refunds WHERE invoice_id=$1) AS returned`,
      [invoiceId],
    );
    const paidGross = round2(Number(rows[0].paid));
    const refundCash = round2(Number(rows[0].cash));
    const returned = round2(Number(rows[0].returned));
    return { paidGross, refundCash, returned, paidNet: round2(paidGross - refundCash) };
  }

  private remainingOf(inv: Invoice, paidNet: number, returned: number): number {
    return round2(Math.max(0, Number(inv.total) - Number(inv.discount) - returned - paidNet));
  }

  /** Enriched invoice view shared by list/create/patch (panel + API shapes). */
  async invoiceView(m: EntityManager, inv: Invoice) {
    const moneyAgg = await this.invoiceMoney(m, inv.id);
    const lines = await m.query<Array<Record<string, unknown>>>(
      `SELECT id, src, description, medicine_id, qty, price, total FROM invoice_lines WHERE invoice_id=$1 ORDER BY id`,
      [inv.id],
    );
    const remaining = this.remainingOf(inv, moneyAgg.paidNet, moneyAgg.returned);
    return {
      ...inv,
      sum: inv.sum,
      paid: money(moneyAgg.paidNet),
      paidGross: money(moneyAgg.paidGross),
      refundCash: money(moneyAgg.refundCash),
      returned: money(moneyAgg.returned),
      refunded: money(moneyAgg.returned),
      remaining: money(remaining),
      net: money(remaining),
      items: lines.map((l) => ({
        id: l.id,
        name: l.description ?? '',
        description: l.description ?? '',
        src: l.src === 'manual' ? null : l.src,
        medicineId: l.medicine_id,
        qty: l.qty ?? 1,
        price: Number(l.price ?? 0),
        sum: Number(l.total ?? 0),
        total: Number(l.total ?? 0),
      })),
    };
  }

  async listEnriched() {
    const items = await this.invoices.find({ order: { id: 'ASC' }, take: 1000 });
    const out = [];
    for (const inv of items) out.push(await this.invoiceView(this.ds.manager, inv));
    return out;
  }

  private parsePanelItems(raw: unknown): Array<{ name: string; price: number; qty: number; src: string }> {
    if (!Array.isArray(raw) || raw.length > 100) throw new BadRequestException({ code: 'validation_failed' });
    return raw.map((it) => {
      if (typeof it !== 'object' || it === null) throw new BadRequestException({ code: 'validation_failed' });
      const o = it as Record<string, unknown>;
      const name = typeof o.name === 'string' ? o.name.trim() : typeof o.description === 'string' ? o.description.trim() : '';
      if (!name || name.length > 200) throw new BadRequestException({ code: 'validation_failed' });
      const price = round2(Number(o.price));
      const qty = Number(o.qty ?? 1);
      if (!Number.isFinite(price) || price < 0 || price > 1000000) throw new BadRequestException({ code: 'validation_failed' });
      if (!Number.isInteger(qty) || qty < 1 || qty > 9999) throw new BadRequestException({ code: 'validation_failed' });
      const src = typeof o.src === 'string' && ['visit', 'rx', 'lab', 'manual'].includes(o.src) ? o.src : 'manual';
      return { name, price, qty, src };
    });
  }

  private async replaceLines(m: EntityManager, inv: Invoice, items: Array<{ name: string; price: number; qty: number; src: string }>) {
    await m.query(`DELETE FROM invoice_lines WHERE invoice_id=$1`, [inv.id]);
    let sum = 0;
    for (const it of items) {
      const total = round2(it.price * it.qty);
      sum = round2(sum + total);
      await m.query(`INSERT INTO invoice_lines (invoice_id, src, description, qty, price, total) VALUES ($1,$2,$3,$4,$5,$6)`, [
        inv.id,
        it.src,
        it.name,
        it.qty,
        money(it.price),
        money(total),
      ]);
    }
    inv.sum = money(sum);
    inv.total = money(sum);
    return sum;
  }

  /** Create accepting BOTH API shape {patientId,visitId,items} and panel shape
   *  {patient,doctor,clinic,visit,appt,pre,auto,type,situation,discount,items}.
   *  `paid` in the body is NOT booked here: the panel logs a payment row right
   *  after creating, and booking it twice would double-count the drawer. */
  async createPanel(body: Record<string, unknown>, userId: number) {
    const patientId = Number(body.patientId ?? body.patient);
    if (!Number.isInteger(patientId) || patientId <= 0) throw new BadRequestException({ code: 'validation_failed' });
    const patient = await this.ds.getRepository(Patient).findOne({ where: { id: patientId } });
    if (!patient) throw new NotFoundException({ code: 'patient_not_found' });
    const optId = (v: unknown): number | null => {
      if (v === undefined || v === null || v === '') return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n <= 0) throw new BadRequestException({ code: 'validation_failed' });
      return n;
    };
    const visitId = optId(body.visitId ?? body.visit);
    if (visitId) {
      const visit = await this.ds.getRepository(Visit).findOne({ where: { id: visitId } });
      if (!visit) throw new NotFoundException({ code: 'visit_not_found' });
      const existing = await this.ds.getRepository(Invoice).findOne({ where: { visitId } });
      if (existing) throw new ConflictException({ code: 'invoice_exists_for_visit', id: existing.id });
    }
    const items = this.parsePanelItems(body.items ?? []);
    // Manual/API invoices need at least one line; a visit-linked auto
    // invoice may start empty and gain lines as charges are added.
    if (!items.length && !visitId) throw new BadRequestException({ code: 'validation_failed', field: 'items' });
    const discount = body.discount === undefined ? 0 : round2(Number(body.discount));
    if (!Number.isFinite(discount) || discount < 0) throw new BadRequestException({ code: 'validation_failed' });
    const situation =
      typeof body.situation === 'string' && ['مفتوحة', 'مغلقة', 'ملغية'].includes(body.situation) ? body.situation : 'مفتوحة';
    try {
      return await this.ds.transaction(async (m) => {
        const repo = m.getRepository(Invoice);
        const inv = await repo.save(
          repo.create({
            patientId,
            visitId,
            doctorId: optId(body.doctorId ?? body.doctor),
            clinicId: optId(body.clinicId ?? body.clinic),
            apptId: optId(body.apptId ?? body.appt),
            isPre: body.pre === true || body.isPre === true,
            isAuto: body.auto === true || body.isAuto === true,
            type: typeof body.type === 'string' && body.type.trim() ? body.type.trim().slice(0, 32) : 'نقد',
            situation,
            discount: money(discount),
            refunded: '0.00',
            total: '0.00',
            sum: '0.00',
            net: '0.00',
            returns: [],
            payAsk: null,
            userId: userId > 0 ? userId : null,
            version: 1,
          }),
        );
        const sum = await this.replaceLines(m, inv, items);
        inv.net = money(Math.max(0, sum - discount));
        inv.version = 2;
        await repo.save(inv);
        return this.invoiceView(m, inv);
      });
    } catch (e: unknown) {
      if ((e as { code?: string })?.code === '23505') throw new ConflictException({ code: 'invoice_exists_for_visit' });
      throw e;
    }
  }

  /** Partial panel PATCH: {visit,doctor,clinic,pre,auto,...}. Only fields
   *  actually present are touched; visitId/patientId/items are never erased
   *  by omission. `paid`/`returned`/`returns` are derived from the ledger
   *  (payments/refunds) and ignored here to avoid double-counting the
   *  payment/refund row the panel inserts immediately afterwards. */
  async patchPanel(id: number, body: Record<string, unknown>) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Invoice);
      const inv = await repo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id=:id', { id }).getOne();
      if (!inv) throw new NotFoundException({ code: 'invoice_not_found' });
      const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
      const optId = (v: unknown): number | null => {
        if (v === null || v === '') return null;
        const n = Number(v);
        if (!Number.isInteger(n) || n <= 0) throw new BadRequestException({ code: 'validation_failed' });
        return n;
      };
      if (has('visit') || has('visitId')) {
        const visitId = optId(body.visitId ?? body.visit);
        if (visitId && visitId !== inv.visitId) {
          const visit = await m.getRepository(Visit).findOne({ where: { id: visitId } });
          if (!visit) throw new NotFoundException({ code: 'visit_not_found' });
          const clash = await repo.findOne({ where: { visitId } });
          if (clash && clash.id !== inv.id) throw new ConflictException({ code: 'invoice_exists_for_visit', id: clash.id });
        }
        inv.visitId = visitId;
      }
      if (has('patient') || has('patientId')) inv.patientId = optId(body.patientId ?? body.patient);
      if (has('doctor') || has('doctorId')) inv.doctorId = optId(body.doctorId ?? body.doctor);
      if (has('clinic') || has('clinicId')) inv.clinicId = optId(body.clinicId ?? body.clinic);
      if (has('appt') || has('apptId')) inv.apptId = optId(body.apptId ?? body.appt);
      if (has('pre') || has('isPre')) inv.isPre = !!(body.pre ?? body.isPre);
      if (has('auto') || has('isAuto')) inv.isAuto = !!(body.auto ?? body.isAuto);
      if (has('type') && typeof body.type === 'string' && body.type.trim()) inv.type = body.type.trim().slice(0, 32);
      if (has('situation')) {
        if (typeof body.situation !== 'string' || !['مفتوحة', 'مغلقة', 'ملغية'].includes(body.situation))
          throw new BadRequestException({ code: 'validation_failed' });
        inv.situation = body.situation;
        if (inv.situation === 'مغلقة' && !inv.closedAt) inv.closedAt = new Date();
        if (inv.situation !== 'مغلقة') inv.closedAt = null;
      }
      if (has('discount')) {
        const d = round2(Number(body.discount));
        if (!Number.isFinite(d) || d < 0 || d > Number(inv.total)) throw new BadRequestException({ code: 'validation_failed' });
        inv.discount = money(d);
      }
      if (has('payAsk')) inv.payAsk = (body.payAsk as Record<string, unknown> | null) ?? null;
      if (has('items')) {
        if (inv.situation === 'مغلقة') throw new ConflictException({ code: 'invoice_closed' });
        await this.replaceLines(m, inv, this.parsePanelItems(body.items));
      }
      const agg = await this.invoiceMoney(m, inv.id);
      inv.refunded = money(agg.returned);
      inv.net = money(this.remainingOf(inv, agg.paidNet, agg.returned));
      inv.version = (inv.version || 1) + 1;
      await repo.save(inv);
      return this.invoiceView(m, inv);
    });
  }

  async deleteInvoice(id: number) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Invoice);
      const inv = await repo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id=:id', { id }).getOne();
      if (!inv) throw new NotFoundException({ code: 'invoice_not_found' });
      const agg = await this.invoiceMoney(m, id);
      if (agg.paidGross > 0 || agg.returned > 0 || agg.refundCash > 0) {
        // Money already moved: cancel, never hard-delete the ledger trail.
        inv.situation = 'ملغية';
        inv.version = (inv.version || 1) + 1;
        await repo.save(inv);
        return { ok: true, cancelled: true, id };
      }
      await m.query(`DELETE FROM invoice_lines WHERE invoice_id=$1`, [id]);
      await repo.delete(id);
      return { ok: true, deleted: true, id };
    });
  }

  // ----- payments -----
  async listPayments() {
    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT p.*, u.username AS user_name FROM payments p LEFT JOIN users u ON u.id=p.user_id ORDER BY p.id ASC LIMIT 2000`,
    );
    return rows.map((r) => this.paymentView(r));
  }
  private paymentView(r: Record<string, unknown>) {
    return {
      id: r.id,
      invoiceId: r.invoice_id,
      patientId: r.patient_id,
      userId: r.user_id,
      userName: r.user_name ?? '',
      amount: Number(r.amount),
      method: r.method,
      note: r.note ?? '',
      isVoid: r.is_void === true,
      voidReason: r.void_reason ?? '',
      voidBy: r.void_by,
      voidAt: r.void_at,
      closeId: r.close_id,
      isAuto: r.is_auto === true,
      createdAt: r.created_at,
    };
  }
  async createPayment(body: Record<string, unknown>, userId: number) {
    const invoiceId = Number(body.invoiceId ?? body.invoice);
    const amount = round2(Number(body.amount));
    if (!Number.isInteger(invoiceId) || invoiceId <= 0 || !(amount > 0) || amount > 1000000)
      throw new BadRequestException({ code: 'validation_failed' });
    const method = typeof body.method === 'string' && body.method.trim() ? body.method.trim().slice(0, 64) : 'نقد';
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Invoice);
      const inv = await repo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id=:id', { id: invoiceId }).getOne();
      if (!inv) throw new NotFoundException({ code: 'invoice_not_found' });
      if (inv.situation === 'ملغية') throw new ConflictException({ code: 'invoice_cancelled' });
      const agg = await this.invoiceMoney(m, invoiceId);
      const remaining = this.remainingOf(inv, agg.paidNet, agg.returned);
      if (amount > remaining + 0.005) throw new ConflictException({ code: 'overpayment', remaining: money(remaining) });
      const payRepo = m.getRepository(Payment);
      const saved = await payRepo.save(
        payRepo.create({
          invoiceId,
          patientId: inv.patientId,
          userId: userId > 0 ? userId : null,
          amount: money(amount),
          method,
          note: typeof body.note === 'string' ? body.note.slice(0, 255) : null,
          isAuto: body.auto === true || body.isAuto === true,
          isVoid: false,
          closeId: null,
        }),
      );
      inv.version = (inv.version || 1) + 1;
      await repo.save(inv);
      const rows = await m.query<Array<Record<string, unknown>>>(
        `SELECT p.*, u.username AS user_name FROM payments p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=$1`,
        [saved.id],
      );
      return this.paymentView(rows[0]);
    });
  }
  async patchPayment(id: number, body: Record<string, unknown>, userId: number) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Payment);
      const p = await repo.createQueryBuilder('p').setLock('pessimistic_write').where('p.id=:id', { id }).getOne();
      if (!p) throw new NotFoundException({ code: 'payment_not_found' });
      if (body.void === true || body.isVoid === true) {
        if (p.closeId) throw new ConflictException({ code: 'already_closed' });
        if (!p.isVoid) {
          p.isVoid = true;
          p.voidReason = typeof body.voidReason === 'string' ? body.voidReason.slice(0, 255) : '';
          p.voidBy = userId > 0 ? userId : null;
          p.voidAt = new Date();
        }
      }
      if (Object.prototype.hasOwnProperty.call(body, 'closeId')) {
        const closeId = body.closeId === null ? null : Number(body.closeId);
        if (closeId !== null && (!Number.isInteger(closeId) || closeId <= 0)) throw new BadRequestException({ code: 'validation_failed' });
        p.closeId = closeId;
      }
      await repo.save(p);
      const rows = await m.query<Array<Record<string, unknown>>>(
        `SELECT p.*, u.username AS user_name FROM payments p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=$1`,
        [id],
      );
      return this.paymentView(rows[0]);
    });
  }

  // ----- refunds -----
  async listRefunds() {
    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT r.*, u.username AS user_name FROM refunds r LEFT JOIN users u ON u.id=r.user_id ORDER BY r.id ASC LIMIT 2000`,
    );
    return rows.map((r) => ({
      id: r.id,
      invoiceId: r.invoice_id,
      patientId: r.patient_id,
      userId: r.user_id,
      userName: r.user_name ?? '',
      amount: Number(r.amount),
      value: Number(r.value),
      lines: r.lines ?? [],
      method: r.method,
      reason: r.reason,
      isAuto: r.is_auto === true,
      closeId: r.close_id,
      createdAt: r.created_at,
    }));
  }
  async createRefund(body: Record<string, unknown>, userId: number) {
    const invoiceId = Number(body.invoiceId ?? body.invoice);
    const cash = round2(Number(body.amount ?? body.cash ?? 0));
    const lines = Array.isArray(body.lines) ? (body.lines as Array<Record<string, unknown>>) : [];
    const value =
      body.value !== undefined
        ? round2(Number(body.value))
        : round2(lines.reduce((s, l) => s + Number(l.price || 0) * Number(l.qty || 0), 0));
    if (!Number.isInteger(invoiceId) || invoiceId <= 0 || cash < 0 || value < 0 || (cash === 0 && value === 0))
      throw new BadRequestException({ code: 'validation_failed' });
    const reason = typeof body.reason === 'string' ? body.reason.trim() : typeof body.note === 'string' ? body.note.trim() : '';
    if (!reason) throw new BadRequestException({ code: 'validation_failed' });
    const method = typeof body.method === 'string' && body.method.trim() ? body.method.trim().slice(0, 64) : 'نقد';
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Invoice);
      const inv = await repo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id=:id', { id: invoiceId }).getOne();
      if (!inv) throw new NotFoundException({ code: 'invoice_not_found' });
      if (inv.situation === 'ملغية') throw new ConflictException({ code: 'invoice_cancelled' });
      const agg = await this.invoiceMoney(m, invoiceId);
      // Cash handed back can never exceed what was overpaid once the returned
      // line value is deducted (finance.js finOverpaid).
      const dueAfter = Math.max(0, round2(Number(inv.total) - Number(inv.discount) - agg.returned - value));
      const maxCash = Math.max(0, round2(agg.paidNet - dueAfter));
      if (cash > maxCash + 0.005) throw new ConflictException({ code: 'refund_exceeds_paid', max: money(maxCash) });
      if (round2(agg.returned + value) > round2(Number(inv.total) - Number(inv.discount)) + 0.005)
        throw new ConflictException({ code: 'refund_exceeds_total' });
      const cleanLines = lines
        .filter((l) => Number(l.qty) > 0)
        .map((l) => ({ name: textOf(l.name ?? ''), qty: Number(l.qty), price: round2(Number(l.price || 0)) }));
      const refundRepo = m.getRepository(Refund);
      const saved = await refundRepo.save(
        refundRepo.create({
          invoiceId,
          patientId: inv.patientId,
          userId: userId > 0 ? userId : null,
          amount: money(cash),
          value: money(value),
          lines: cleanLines,
          method,
          reason: reason.slice(0, 500),
          isAuto: body.auto === true || body.isAuto === true,
          closeId: null,
        }),
      );
      // Mirror returned value + per-line returns onto the invoice.
      const returns = Array.isArray(inv.returns) ? [...inv.returns] : [];
      for (const l of cleanLines) {
        returns.push({ key: `${l.name}|${l.price}`, name: l.name, qty: l.qty, value: money(round2(l.price * l.qty)) });
      }
      inv.returns = returns;
      const after = await this.invoiceMoney(m, invoiceId);
      inv.refunded = money(after.returned);
      inv.net = money(this.remainingOf(inv, after.paidNet, after.returned));
      inv.version = (inv.version || 1) + 1;
      await repo.save(inv);
      return {
        id: saved.id,
        invoiceId,
        patientId: inv.patientId,
        amount: cash,
        value,
        lines: cleanLines,
        method,
        reason,
        isAuto: saved.isAuto,
        closeId: null,
        createdAt: saved.createdAt,
        invoice: await this.invoiceView(m, inv),
      };
    });
  }
  async patchRefund(id: number, body: Record<string, unknown>) {
    // Only the cash-close link may change; a refund itself is immutable.
    if (!Object.prototype.hasOwnProperty.call(body, 'closeId')) throw new ConflictException({ code: 'refund_immutable' });
    const repo = this.ds.getRepository(Refund);
    const r = await repo.findOne({ where: { id } });
    if (!r) throw new NotFoundException({ code: 'refund_not_found' });
    r.closeId = body.closeId === null ? null : Number(body.closeId);
    await repo.save(r);
    return r;
  }

  // ----- expenses -----
  async listExpenses() {
    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT e.*, u.username AS user_name FROM expenses e LEFT JOIN users u ON u.id=e.user_id ORDER BY e.id ASC LIMIT 2000`,
    );
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      desc: r.desc,
      amount: Number(r.amount),
      method: r.method,
      ref: r.ref ?? '',
      userId: r.user_id,
      userName: r.user_name ?? '',
      isVoid: r.is_void === true,
      voidReason: r.void_reason ?? '',
      voidBy: r.void_by,
      voidAt: r.void_at,
      closeId: r.close_id,
      createdAt: r.created_at,
    }));
  }
  async createExpense(body: Record<string, unknown>, userId: number) {
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const desc = typeof body.desc === 'string' ? body.desc.trim() : typeof body.description === 'string' ? body.description.trim() : '';
    const amount = round2(Number(body.amount));
    if (!category || !desc || !(amount > 0) || amount > 1000000) throw new BadRequestException({ code: 'validation_failed' });
    const method = typeof body.method === 'string' && body.method.trim() ? body.method.trim().slice(0, 64) : 'نقد';
    const repo = this.ds.getRepository(Expense);
    const saved = await repo.save(
      repo.create({
        category: category.slice(0, 120),
        desc: desc.slice(0, 500),
        amount: money(amount),
        method,
        ref: typeof body.ref === 'string' ? body.ref.slice(0, 120) : '',
        userId: userId > 0 ? userId : null,
        isVoid: false,
        closeId: null,
      }),
    );
    return { ...saved, amount: Number(saved.amount) };
  }
  async patchExpense(id: number, body: Record<string, unknown>, userId: number) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Expense);
      const e = await repo.createQueryBuilder('e').setLock('pessimistic_write').where('e.id=:id', { id }).getOne();
      if (!e) throw new NotFoundException({ code: 'expense_not_found' });
      if (body.void === true || body.isVoid === true) {
        if (e.closeId) throw new ConflictException({ code: 'already_closed' });
        if (!e.isVoid) {
          e.isVoid = true;
          e.voidReason = typeof body.voidReason === 'string' ? body.voidReason.slice(0, 255) : '';
          e.voidBy = userId > 0 ? userId : null;
          e.voidAt = new Date();
        }
      } else if (!e.closeId && !e.isVoid) {
        if (typeof body.category === 'string' && body.category.trim()) e.category = body.category.trim().slice(0, 120);
        if (typeof body.desc === 'string' && body.desc.trim()) e.desc = body.desc.trim().slice(0, 500);
        if (body.amount !== undefined) {
          const a = round2(Number(body.amount));
          if (!(a > 0)) throw new BadRequestException({ code: 'validation_failed' });
          e.amount = money(a);
        }
        if (typeof body.method === 'string' && body.method.trim()) e.method = body.method.trim().slice(0, 64);
      }
      if (Object.prototype.hasOwnProperty.call(body, 'closeId')) e.closeId = body.closeId === null ? null : Number(body.closeId);
      await repo.save(e);
      return { ...e, amount: Number(e.amount) };
    });
  }

  // ----- cash closes -----
  async listCashCloses() {
    const rows = await this.ds.getRepository(CashClose).find({ order: { id: 'ASC' }, take: 1000 });
    return rows.map((r) => ({
      ...r,
      opening: Number(r.opening),
      cashIn: Number(r.cashIn),
      cashRefunds: Number(r.cashRefunds),
      cashExpenses: Number(r.cashExpenses),
      expected: Number(r.expected),
      counted: Number(r.counted),
      diff: Number(r.diff),
      deposit: Number(r.deposit),
      carry: Number(r.carry),
      collected: Number(r.collected),
      refunded: Number(r.refunded),
      spent: Number(r.spent),
      net: Number(r.net),
      from: r.fromDate,
      to: r.toDate,
    }));
  }
  async createCashClose(body: Record<string, unknown>, userId: number) {
    const opening = round2(Number(body.opening ?? 0));
    const counted = round2(Number(body.counted));
    const deposit = round2(Number(body.deposit ?? 0));
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (opening < 0 || !(counted >= 0) || deposit < 0 || deposit > counted) throw new BadRequestException({ code: 'validation_failed' });
    return this.ds.transaction(async (m) => {
      // Lock the open ledger rows so a concurrent payment cannot slip in/out.
      const pays = await m.query<Array<{ id: number; amount: string; method: string; created_at: Date }>>(
        `SELECT id, amount, method, created_at FROM payments WHERE close_id IS NULL AND is_void=false FOR UPDATE`,
      );
      const refs = await m.query<Array<{ id: number; amount: string; method: string; created_at: Date }>>(
        `SELECT id, amount, method, created_at FROM refunds WHERE close_id IS NULL FOR UPDATE`,
      );
      const exps = await m.query<Array<{ id: number; amount: string; method: string; created_at: Date }>>(
        `SELECT id, amount, method, created_at FROM expenses WHERE close_id IS NULL AND is_void=false FOR UPDATE`,
      );
      const sumBy = (rows: Array<{ amount: string; method: string }>, method: string) =>
        round2(rows.filter((r) => r.method === method).reduce((s, r) => s + Number(r.amount), 0));
      const sumAll = (rows: Array<{ amount: string }>) => round2(rows.reduce((s, r) => s + Number(r.amount), 0));
      const cashIn = sumBy(pays, 'نقد');
      const cashRefunds = sumBy(refs, 'نقد');
      const cashExpenses = sumBy(exps, 'نقد');
      const expected = round2(opening + cashIn - cashRefunds - cashExpenses);
      const diff = round2(counted - expected);
      const n = pays.length + refs.length + exps.length;
      if (!n && opening === counted && !deposit) throw new ConflictException({ code: 'nothing_to_close' });
      if (diff !== 0 && !note) throw new BadRequestException({ code: 'diff_note_required', diff: money(diff) });
      const other: Record<string, unknown> = {};
      for (const method of ['بطاقة', 'تحويل']) {
        other[method] = { in: sumBy(pays, method), refunds: sumBy(refs, method), expenses: sumBy(exps, method) };
      }
      const dates = [...pays, ...refs, ...exps].map((r) => new Date(r.created_at).toISOString().slice(0, 10)).sort();
      const repo = m.getRepository(CashClose);
      const saved = await repo.save(
        repo.create({
          userId: userId > 0 ? userId : null,
          opening: money(opening),
          cashIn: money(cashIn),
          cashRefunds: money(cashRefunds),
          cashExpenses: money(cashExpenses),
          expected: money(expected),
          counted: money(counted),
          diff: money(diff),
          deposit: money(deposit),
          carry: money(round2(counted - deposit)),
          other,
          nIn: pays.length,
          nRef: refs.length,
          nExp: exps.length,
          collected: money(sumAll(pays)),
          refunded: money(sumAll(refs)),
          spent: money(sumAll(exps)),
          net: money(round2(sumAll(pays) - sumAll(refs) - sumAll(exps))),
          fromDate: typeof body.from === 'string' && body.from ? body.from : (dates[0] ?? today()),
          toDate: typeof body.to === 'string' && body.to ? body.to : today(),
          note: note.slice(0, 500),
        }),
      );
      if (pays.length) await m.query(`UPDATE payments SET close_id=$1 WHERE id=ANY($2::int[])`, [saved.id, pays.map((r) => r.id)]);
      if (refs.length) await m.query(`UPDATE refunds SET close_id=$1 WHERE id=ANY($2::int[])`, [saved.id, refs.map((r) => r.id)]);
      if (exps.length) await m.query(`UPDATE expenses SET close_id=$1 WHERE id=ANY($2::int[])`, [saved.id, exps.map((r) => r.id)]);
      const list = await this.listCashClosesIn(m);
      return list.find((c) => c.id === saved.id);
    });
  }
  private async listCashClosesIn(m: EntityManager) {
    const rows = await m.getRepository(CashClose).find({ order: { id: 'ASC' } });
    return rows.map((r) => ({ ...r, from: r.fromDate, to: r.toDate }));
  }
  async patchCashClose(id: number, body: Record<string, unknown>) {
    const repo = this.ds.getRepository(CashClose);
    const c = await repo.findOne({ where: { id } });
    if (!c) throw new NotFoundException({ code: 'cash_close_not_found' });
    if (typeof body.note === 'string') c.note = body.note.slice(0, 500);
    await repo.save(c);
    return c;
  }
}
