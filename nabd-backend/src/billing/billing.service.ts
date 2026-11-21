import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Invoice } from '../entities/clinical.entities';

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
