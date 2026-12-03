import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Supplier } from './supplier.entity';
import { Supply } from './supply.entity';
import { SupplyMovement } from './supply-movement.entity';
import { Notification } from '../entities/ops.entities';
import { Purchase, PurchaseLine } from './purchase.entity';
import { PurchasePayment } from './purchase-payment.entity';
import { isUniqueViolation } from '../common/db-errors';
import { isValidDateStr } from '../common/dates';

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

@Injectable()
export class PurchasingService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Supplier) private readonly suppliers: Repository<Supplier>,
    @InjectRepository(Supply) private readonly supplies: Repository<Supply>,
    @InjectRepository(SupplyMovement) private readonly movements: Repository<SupplyMovement>,
    @InjectRepository(Purchase) private readonly purchases: Repository<Purchase>,
    @InjectRepository(PurchasePayment) private readonly purchasePayments: Repository<PurchasePayment>,
  ) {}

  // Suppliers
  async listSuppliers() {
    return this.suppliers.find({ where: { active: true }, order: { id: 'ASC' } });
  }
  async createSupplier(body: { name?: string }) {
    const name = (body?.name || '').trim();
    if (!name || name.length > 120) throw new BadRequestException({ code: 'validation_failed' });
    const key = norm(name);
    const existing = await this.suppliers.findOne({ where: { identityKey: key } });
    if (existing) throw new ConflictException({ code: 'duplicate_identity' });
    try {
      return await this.suppliers.save(this.suppliers.create({ name, identityKey: key, active: true }));
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_identity' });
      throw e;
    }
  }
  async patchSupplier(id: number, body: { name?: string; active?: boolean }) {
    const s = await this.suppliers.findOne({ where: { id } });
    if (!s) throw new NotFoundException();
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name || name.length > 120) throw new BadRequestException({ code: 'validation_failed' });
      s.name = name;
      s.identityKey = norm(name);
    }
    if (body.active !== undefined) s.active = !!body.active;
    try {
      return await this.suppliers.save(s);
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_identity' });
      throw e;
    }
  }

  // Supplies
  async listSupplies() {
    return this.supplies.find({ where: { active: true }, order: { id: 'ASC' } });
  }
  async createSupply(body: { name?: string; minStock?: number; cost?: number }) {
    const name = (body?.name || '').trim();
    if (!name || name.length > 120) throw new BadRequestException({ code: 'validation_failed' });
    const key = norm(name);
    const existing = await this.supplies.findOne({ where: { identityKey: key } });
    if (existing) throw new ConflictException({ code: 'duplicate_identity' });
    const minStock = Number(body?.minStock ?? 0);
    if (!Number.isInteger(minStock) || minStock < 0) throw new BadRequestException({ code: 'validation_failed' });
    const cost = Number(body?.cost ?? 0);
    if (!Number.isFinite(cost) || cost < 0) throw new BadRequestException({ code: 'validation_failed' });
    try {
      return await this.supplies.save(
        this.supplies.create({ name, identityKey: key, minStock, cost: cost.toFixed(2), stock: 0, active: true }),
      );
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_identity' });
      throw e;
    }
  }
  async patchSupply(id: number, body: { name?: string; minStock?: number; cost?: number; active?: boolean }) {
    const s = await this.supplies.findOne({ where: { id } });
    if (!s) throw new NotFoundException();
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name || name.length > 120) throw new BadRequestException({ code: 'validation_failed' });
      s.name = name;
      s.identityKey = norm(name);
    }
    if (body.minStock !== undefined) {
      const ms = Number(body.minStock);
      if (!Number.isInteger(ms) || ms < 0) throw new BadRequestException({ code: 'validation_failed' });
      s.minStock = ms;
    }
    if (body.cost !== undefined) {
      const c = Number(body.cost);
      if (!Number.isFinite(c) || c < 0) throw new BadRequestException({ code: 'validation_failed' });
      s.cost = c.toFixed(2);
    }
    if (body.active !== undefined) s.active = !!body.active;
    try {
      return await this.supplies.save(s);
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_identity' });
      throw e;
    }
  }

  // Consume
  async consume(supplyId: number, body: { qty?: number; reason?: string }, _user: unknown) {
    const qty = Number(body?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) throw new BadRequestException({ code: 'validation_failed' });
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 200) throw new BadRequestException({ code: 'validation_failed' });

    return this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(Supply);
      const supply = await repo.createQueryBuilder('s').setLock('pessimistic_write').where('s.id = :id', { id: supplyId }).getOne();
      if (!supply) throw new NotFoundException();
      if (supply.stock < qty) throw new ConflictException({ code: 'insufficient_stock' });
      const wasAbove = supply.stock > supply.minStock;
      supply.stock -= qty;
      const nowAtOrBelow = supply.stock <= supply.minStock;
      await repo.save(supply);
      await manager
        .getRepository(SupplyMovement)
        .save(manager.getRepository(SupplyMovement).create({ supplyId, kind: 'consume', qty, refId: null }));
      if (wasAbove && nowAtOrBelow) {
        const notifRepo = manager.getRepository(Notification);
        await notifRepo.save(
          notifRepo.create({
            type: 'low_stock',
            targetRole: 'purchasing',
            payload: { supplyId, stock: supply.stock, minStock: supply.minStock },
          }),
        );
      }
      return supply;
    });
  }

  async listMovements(supplyId: number) {
    return this.movements.find({ where: { supplyId }, order: { id: 'ASC' }, take: 200 });
  }

  async listPurchases() {
    return this.purchases.find({ order: { id: 'DESC' }, take: 200 });
  }

  async createPurchase(body: { supplierId?: number; date?: string; invoiceNo?: string; lines?: unknown; note?: string }) {
    const supplierId = Number(body?.supplierId);
    if (!Number.isInteger(supplierId) || supplierId <= 0) throw new BadRequestException({ code: 'validation_failed' });
    const supplier = await this.suppliers.findOne({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException();

    const date = typeof body?.date === 'string' ? body.date.trim() : '';
    if (!isValidDateStr(date)) throw new BadRequestException({ code: 'validation_failed' });

    const rawLines = body?.lines;
    if (!Array.isArray(rawLines) || rawLines.length < 1 || rawLines.length > 100)
      throw new BadRequestException({ code: 'validation_failed' });

    const lines: PurchaseLine[] = [];
    const seen = new Set<number>();
    let total = 0;
    for (const l of rawLines) {
      if (typeof l !== 'object' || l === null) throw new BadRequestException({ code: 'validation_failed' });
      const supplyId = Number((l as { supplyId?: unknown }).supplyId);
      if (!Number.isInteger(supplyId) || supplyId <= 0) throw new BadRequestException({ code: 'validation_failed' });
      if (seen.has(supplyId)) throw new BadRequestException({ code: 'validation_failed' });
      seen.add(supplyId);
      const supply = await this.supplies.findOne({ where: { id: supplyId } });
      if (!supply) throw new NotFoundException();
      const qty = Number((l as { qty?: unknown }).qty);
      if (!Number.isInteger(qty) || qty < 1) throw new BadRequestException({ code: 'validation_failed' });
      const cost = Number((l as { cost?: unknown }).cost);
      if (!Number.isFinite(cost) || cost < 0) throw new BadRequestException({ code: 'validation_failed' });
      const costRounded = Math.round(cost * 100) / 100;
      lines.push({ supplyId, qty, cost: costRounded.toFixed(2) });
      total = Math.round((total + costRounded * qty) * 100) / 100;
    }

    const note = typeof body?.note === 'string' ? body.note.trim() : null;
    const invoiceNo = typeof body?.invoiceNo === 'string' ? body.invoiceNo.trim() : null;

    return this.purchases.save(
      this.purchases.create({
        supplierId,
        date,
        invoiceNo,
        note,
        lines,
        total: total.toFixed(2),
        status: 'draft',
        version: 1,
      }),
    );
  }

  async patchPurchase(
    id: number,
    body: { supplierId?: number; date?: string; invoiceNo?: string; lines?: unknown; note?: string; version?: number },
  ) {
    const p = await this.purchases.findOne({ where: { id } });
    if (!p) throw new NotFoundException();
    if (p.status !== 'draft') throw new ConflictException({ code: 'already_received' });
    const version = Number(body?.version);
    if (Number.isFinite(version) && version !== p.version) throw new ConflictException({ code: 'stale', current: p.version });

    if (body.supplierId !== undefined) {
      const sid = Number(body.supplierId);
      if (!Number.isInteger(sid) || sid <= 0) throw new BadRequestException({ code: 'validation_failed' });
      const supplier = await this.suppliers.findOne({ where: { id: sid } });
      if (!supplier) throw new NotFoundException();
      p.supplierId = sid;
    }
    if (body.date !== undefined) {
      const d = String(body.date).trim();
      if (!isValidDateStr(d)) throw new BadRequestException({ code: 'validation_failed' });
      p.date = d;
    }
    if (body.invoiceNo !== undefined) p.invoiceNo = body.invoiceNo ? String(body.invoiceNo).trim() : null;
    if (body.note !== undefined) p.note = body.note ? String(body.note).trim() : null;

    if (body.lines !== undefined) {
      const rawLines = body.lines;
      if (!Array.isArray(rawLines) || rawLines.length < 1 || rawLines.length > 100)
        throw new BadRequestException({ code: 'validation_failed' });
      const lines: PurchaseLine[] = [];
      const seen = new Set<number>();
      let total = 0;
      for (const l of rawLines) {
        if (typeof l !== 'object' || l === null) throw new BadRequestException({ code: 'validation_failed' });
        const supplyId = Number((l as { supplyId?: unknown }).supplyId);
        if (!Number.isInteger(supplyId) || supplyId <= 0) throw new BadRequestException({ code: 'validation_failed' });
        if (seen.has(supplyId)) throw new BadRequestException({ code: 'validation_failed' });
        seen.add(supplyId);
        const supply = await this.supplies.findOne({ where: { id: supplyId } });
        if (!supply) throw new NotFoundException();
        const qty = Number((l as { qty?: unknown }).qty);
        if (!Number.isInteger(qty) || qty < 1) throw new BadRequestException({ code: 'validation_failed' });
        const cost = Number((l as { cost?: unknown }).cost);
        if (!Number.isFinite(cost) || cost < 0) throw new BadRequestException({ code: 'validation_failed' });
        const costRounded = Math.round(cost * 100) / 100;
        lines.push({ supplyId, qty, cost: costRounded.toFixed(2) });
        total = Math.round((total + costRounded * qty) * 100) / 100;
      }
      p.lines = lines;
      p.total = total.toFixed(2);
    }

    p.version = (p.version || 1) + 1;
    return this.purchases.save(p);
  }

  async cancelPurchase(id: number) {
    // Lock the row so a concurrent receive cannot flip it to 'received' between
    // the status check and the save (which would wrongly cancel a received order).
    return this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(Purchase);
      const p = await repo.createQueryBuilder('p').setLock('pessimistic_write').where('p.id = :id', { id }).getOne();
      if (!p) throw new NotFoundException();
      if (p.status !== 'draft') throw new ConflictException({ code: 'purchase_cancelled' });
      p.status = 'cancelled';
      p.version = (p.version || 1) + 1;
      return repo.save(p);
    });
  }

  async receivePurchase(id: number, _user: unknown) {
    return this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(Purchase);
      const p = await repo.createQueryBuilder('p').setLock('pessimistic_write').where('p.id = :id', { id }).getOne();
      if (!p) throw new NotFoundException();
      if (p.status === 'cancelled') throw new ConflictException({ code: 'purchase_cancelled' });
      if (p.status === 'received') throw new ConflictException({ code: 'already_received' });
      if (p.status !== 'draft') throw new ConflictException({ code: 'already_received' });

      // lock supplies in ascending id order
      const supplyIds = p.lines.map((l) => l.supplyId).sort((a, b) => a - b);
      const supplies = new Map<number, Supply>();
      for (const sid of supplyIds) {
        const s = await manager
          .getRepository(Supply)
          .createQueryBuilder('s')
          .setLock('pessimistic_write')
          .where('s.id = :id', { id: sid })
          .getOne();
        if (!s) throw new NotFoundException();
        supplies.set(sid, s);
      }

      for (const line of p.lines) {
        const supply = supplies.get(line.supplyId)!;
        const qty = line.qty;
        supply.stock += qty;
        await manager.getRepository(Supply).save(supply);
        await manager
          .getRepository(SupplyMovement)
          .save(manager.getRepository(SupplyMovement).create({ supplyId: line.supplyId, kind: 'receive', qty, refId: p.id }));
      }

      p.status = 'received';
      p.receivedAt = new Date();
      p.receivedBy = typeof _user === 'object' && _user !== null && 'id' in _user ? Number((_user as Record<string, unknown>).id) : null;
      p.version = (p.version || 1) + 1;
      return repo.save(p);
    });
  }

  async payPurchase(id: number, body: { amount?: number; method?: string }, user: { id: number }) {
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) throw new BadRequestException({ code: 'validation_failed' });
    const amountRounded = Math.round(amount * 100) / 100;

    return this.ds.transaction(async (manager) => {
      const repo = manager.getRepository(Purchase);
      const p = await repo.createQueryBuilder('p').setLock('pessimistic_write').where('p.id = :id', { id }).getOne();
      if (!p) throw new NotFoundException();
      if (p.status !== 'received') throw new ConflictException({ code: 'purchase_not_received' });

      const paidRow = await manager
        .getRepository(PurchasePayment)
        .createQueryBuilder('pp')
        .select('COALESCE(SUM(pp.amount),0)', 'sum')
        .where('pp.purchase_id = :id', { id })
        .getRawOne<{ sum: string }>();
      const totalPaid = Number(paidRow?.sum ?? 0);
      if (amountRounded > Math.round((Number(p.total) - totalPaid) * 100) / 100 + 0.001) throw new ConflictException({ code: 'overpay' });

      // gapless receipt
      const counterRows = await manager.query<Array<{ value: number }>>(
        `INSERT INTO counters(key, value) VALUES ('receipt:purchase_payment', 1) ON CONFLICT (key) DO UPDATE SET value = counters.value + 1 RETURNING value`,
      );
      const receiptNo = counterRows?.[0]?.value;

      const payment = manager.getRepository(PurchasePayment).create({
        purchaseId: id,
        amount: amountRounded.toFixed(2),
        method: body?.method || 'cash',
        userId: user?.id ?? null,
        receiptNo,
      });
      await manager.getRepository(PurchasePayment).save(payment);

      p.paid = (Math.round((totalPaid + amountRounded) * 100) / 100).toFixed(2);
      p.version = (p.version || 1) + 1;
      await repo.save(p);
      return { payment, purchase: p };
    });
  }

  async listPurchasePayments(id: number) {
    return this.purchasePayments.find({ where: { purchaseId: id }, order: { id: 'ASC' } });
  }

  async printPurchase(id: number) {
    const p = await this.purchases.findOne({ where: { id } });
    if (!p) throw new NotFoundException();
    const supplier = await this.suppliers.findOne({ where: { id: p.supplierId } });
    const brandRows = await this.ds.query<Array<{ value: Record<string, unknown> }>>(`SELECT value FROM app_settings WHERE key = 'brand'`);
    const brand = brandRows?.[0]?.value ?? {};
    const payments = await this.purchasePayments.find({ where: { purchaseId: id } });
    const paid = payments.reduce((acc, pp) => acc + Number(pp.amount), 0);
    return {
      brand,
      supplier: supplier?.name ?? null,
      number: p.id,
      date: p.date,
      invoiceNo: p.invoiceNo,
      status: p.status,
      lines: p.lines,
      total: p.total,
      paid: paid.toFixed(2),
      remaining: (Math.round((Number(p.total) - paid) * 100) / 100).toFixed(2),
      createdBy: p.receivedBy,
    };
  }
}
