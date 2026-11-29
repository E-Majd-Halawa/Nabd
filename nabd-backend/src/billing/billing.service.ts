import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Invoice, InvoiceLine, Patient, Visit } from '../entities/clinical.entities';

// NOTE: Payment records are not persisted as separate rows in this scaffold because
// the `payments` table/entity is part of the full P1 baseline which has not been
// ported yet. Only the invoice `total` is accumulated (with FOR UPDATE row lock and
// 2-decimal rounding). When the payments entity is added, `pay()` should also insert
// a payment row inside the same transaction.
@Injectable()
export class BillingService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
  ) {}

  async list() {
    return this.invoices.find({ order: { id: 'ASC' } });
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

  async pay(invoiceId: number, amount: number) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Invoice);
      const inv = await repo.createQueryBuilder('i').setLock('pessimistic_write').where('i.id = :id', { id: invoiceId }).getOne();
      if (!inv) throw new NotFoundException();
      const currentCents = Math.round(Number(inv.total) * 100);
      const amountCents = Math.round(amount * 100);
      const nextCents = currentCents + amountCents;
      inv.total = (nextCents / 100).toFixed(2);
      inv.version = (inv.version || 1) + 1;
      return repo.save(inv);
    });
  }
}
