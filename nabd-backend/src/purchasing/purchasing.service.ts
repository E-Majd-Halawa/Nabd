import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Supplier } from './supplier.entity';
import { Supply } from './supply.entity';
import { SupplyMovement } from './supply-movement.entity';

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
    return this.suppliers.save(this.suppliers.create({ name, identityKey: key, active: true }));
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
    return this.suppliers.save(s);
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
    return this.supplies.save(this.supplies.create({ name, identityKey: key, minStock, cost: cost.toFixed(2), stock: 0, active: true }));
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
    return this.supplies.save(s);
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
      supply.stock -= qty;
      await repo.save(supply);
      await manager
        .getRepository(SupplyMovement)
        .save(manager.getRepository(SupplyMovement).create({ supplyId, kind: 'consume', qty, refId: null }));
      return supply;
    });
  }

  async listMovements(supplyId: number) {
    return this.movements.find({ where: { supplyId }, order: { id: 'ASC' } });
  }
}
