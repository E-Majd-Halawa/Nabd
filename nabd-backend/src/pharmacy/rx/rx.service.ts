import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In, EntityManager } from 'typeorm';
import { Prescription } from './prescription.entity';
import { Visit, Patient, RxItem, VISIT_STATUS, Doctor } from '../../entities/clinical.entities';
import { Medicine, MedBatch, Notification, StockMovement } from '../../entities/ops.entities';
import { UserRole } from '../../entities/core.entities';
import { AuthedUser } from '../../common/request.types';
import { norm } from '../../common/text';
import { today } from '../../common/dates';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { filterFields } from '../../common/permissions';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { InvoicesService } from '../../billing/invoices.service';
import { InteractionsService } from '../interactions/interactions.service';

/**
 * Prescription statuses (frontend: flow.js RX_ST).
 *   new: 'جديدة', done: 'مصروفة', part: 'مصروفة جزئياً', cancel: 'ملغاة'
 */
export const RX_STATUS = {
  NEW: 'جديدة',
  DISPENSED: 'مصروفة',
  PARTIAL: 'مصروفة جزئياً',
  CANCELLED: 'ملغاة',
} as const;

/** Caps (frontend: visit.js `mUnits` default 1, `mDays` min 1 default 5, flow.js FREQS 1..4). */
export const RX_LIMITS = {
  MAX_ITEMS: 30,
  MAX_UNITS: 20,
  MAX_FREQ: 4,
  MAX_DAYS: 90,
  MAX_QTY: 1000000,
  MAX_NOTE: 200,
} as const;

export interface RxItemInput {
  medicineId?: unknown;
  units?: unknown;
  freq?: unknown;
  days?: unknown;
  note?: unknown;
  qty?: unknown;
}

export interface CreateRxBody {
  items?: unknown;
  confirmAllergy?: unknown;
  confirmInteraction?: unknown;
}

export interface AllergyHit {
  medicineId: number;
  key: string;
}

/** Splits an allergy/keys string into normalized tokens (commas, Arabic comma, spaces). */
export function allergyTokens(text: unknown): string[] {
  if (typeof text !== 'string') return [];
  return norm(text)
    .split(/[,،\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

/**
 * Allergy check between the patient's recorded allergies and a medicine's allergy keys.
 * Whole-token match (the frontend uses a substring match — see the deviation note in DESIGN.md).
 */
export function allergyHitsFor(patientAllergies: unknown, allergyKeys: unknown): string[] {
  const patientTokens = new Set(allergyTokens(patientAllergies));
  if (patientTokens.size === 0) return [];
  const keys = typeof allergyKeys === 'string' ? allergyKeys.split(/[,،]/) : [];
  const hits: string[] = [];
  for (const raw of keys) {
    const original = raw.trim();
    if (!original) continue;
    const token = norm(original);
    // the frontend ignores very short keys (flow.js allergyHits: norm(k).length > 2)
    if (token.length <= 2) continue;
    if (patientTokens.has(token) && !hits.includes(original)) hits.push(original);
  }
  return hits;
}

@Injectable()
export class RxService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(Prescription) private readonly rx: Repository<Prescription>,
    @InjectRepository(Notification) private readonly notifs: Repository<Notification>,
    private readonly realtime: RealtimeGateway,
    private readonly idempotency: IdempotencyService,
    private readonly invoices: InvoicesService,
    private readonly interactions: InteractionsService,
  ) {}

  /**
   * POST /visits/:id/rx — create a prescription for a visit.
   * Rules (frontend: visit.js `sendRx` / `formLine`, flow.js `allergyHits`, flow.js `medStatus`):
   *  - the prescribing doctor owns the visit and the visit is still running;
   *  - qty = units x freq x days (server-side; the client may not send qty);
   *  - the medicine fields are snapshotted at order time;
   *  - an inactive medicine or a medicine whose ONLY stock is expired is rejected;
   *  - an allergy hit must be confirmed explicitly, otherwise nothing is saved.
   */
  async create(visitId: number, body: CreateRxBody, user: AuthedUser) {
    const rawItems = body?.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > RX_LIMITS.MAX_ITEMS) {
      throw new BadRequestException({ code: 'rx_bad_items' });
    }

    const items = rawItems.map((raw) => this.validateItem(raw));
    const seen = new Set<number>();
    for (const it of items) {
      if (seen.has(it.medicineId)) throw new BadRequestException({ code: 'rx_duplicate_medicine' });
      seen.add(it.medicineId);
    }

    const visit = await this.ds.getRepository(Visit).findOne({ where: { id: visitId } });
    if (!visit) throw new NotFoundException();
    // a doctor may only prescribe for their own visit (foreign resource -> 404)
    if (user.role === UserRole.DOCTOR && visit.doctorId !== user.doctorId) throw new NotFoundException();
    if (visit.status !== VISIT_STATUS.RUNNING) throw new ConflictException({ code: 'visit_closed' });
    if (!visit.patientId) throw new NotFoundException();

    const patient = await this.ds.getRepository(Patient).findOne({ where: { id: visit.patientId } });
    if (!patient) throw new NotFoundException();

    const medicineIds = items.map((i) => i.medicineId).sort((a, b) => a - b);
    const meds = await this.ds.getRepository(Medicine).find({ where: { id: In(medicineIds) } });
    const medById = new Map(meds.map((m) => [m.id, m]));
    for (const id of medicineIds) {
      const med = medById.get(id);
      if (!med) throw new NotFoundException({ code: 'medicine_not_found' });
      if (!med.active) throw new ConflictException({ code: 'medicine_inactive' });
    }

    // a medicine whose ONLY stock is expired cannot be prescribed (frontend: flow.js medStatus)
    const todayStr = today();
    const stockRows = await this.ds.query<Array<{ medicine_id: number; available: string; expired: string }>>(
      `SELECT medicine_id,
              COALESCE(SUM(qty) FILTER (WHERE expiry >= $2), 0)::text AS available,
              COALESCE(SUM(qty) FILTER (WHERE expiry < $2), 0)::text AS expired
         FROM med_batches
        WHERE medicine_id = ANY($1::int[])
        GROUP BY medicine_id`,
      [medicineIds, todayStr],
    );
    const stockById = new Map(stockRows.map((r) => [Number(r.medicine_id), r]));
    for (const id of medicineIds) {
      const row = stockById.get(id);
      const available = Number(row?.available ?? 0);
      const expired = Number(row?.expired ?? 0);
      if (available === 0 && expired > 0) throw new ConflictException({ code: 'expired_stock', details: { medicineId: id } });
    }

    // allergy check — nothing is saved when the hits are not confirmed
    const hits: AllergyHit[] = [];
    for (const it of items) {
      const med = medById.get(it.medicineId)!;
      for (const key of allergyHitsFor(patient.allergies, med.allergyKeys)) {
        hits.push({ medicineId: it.medicineId, key });
      }
    }
    if (hits.length > 0 && body.confirmAllergy !== true) {
      throw new ConflictException({ code: 'allergy_confirm_required', details: { hits } });
    }

    // drug interactions (step 27): compute pairs; severe requires confirmInteraction
    const interactions = await this.interactions.checkForItems(
      items.map((it) => ({ name: medById.get(it.medicineId)!.name, medicineId: it.medicineId })),
      (id) => medById.get(id),
    );
    const severe = interactions.filter((x) => x.severity === 'severe');
    if (severe.length > 0 && body.confirmInteraction !== true) {
      throw new ConflictException({ code: 'interaction_confirm_required', details: { interactions: severe } });
    }

    const rxItems: RxItem[] = items.map((it) => {
      const med = medById.get(it.medicineId)!;
      return {
        medicineId: med.id,
        name: med.name,
        strength: med.strength,
        form: med.form,
        price: Number(med.price).toFixed(2),
        units: it.units,
        freq: it.freq,
        days: it.days,
        qty: it.units * it.freq * it.days,
        note: it.note,
        dispensed: 0,
        batches: [],
      };
    });

    const saved = await this.ds.transaction(async (manager) => {
      const rxRepo = manager.getRepository(Prescription);
      const notifRepo = manager.getRepository(Notification);
      const created = await rxRepo.save(
        rxRepo.create({
          visitId: visit.id,
          patientId: visit.patientId!,
          doctorId: visit.doctorId ?? user.doctorId ?? 0,
          date: todayStr,
          status: RX_STATUS.NEW,
          items: rxItems,
          version: 1,
        }),
      );
      await notifRepo.save(
        notifRepo.create({
          type: 'rx_new',
          targetRole: UserRole.PHARMACIST,
          payload: { rxId: created.id, visitId: visit.id, patientId: visit.patientId, doctorId: created.doctorId, items: rxItems.length },
        }),
      );
      return created;
    });

    // realtime AFTER the transaction committed
    this.realtime.broadcastUpsert('prescriptions', {
      id: saved.id,
      visitId: saved.visitId,
      patientId: saved.patientId,
      doctorId: saved.doctorId,
      date: saved.date,
      status: saved.status,
      items: saved.items,
      version: saved.version,
      createdAt: saved.createdAt,
    });

    return { ...saved, interactions };
  }

  /** Frontend RX_ST status strings. */
  static readonly STATUSES = {
    NEW: RX_STATUS.NEW,
    DISPENSED: RX_STATUS.DISPENSED,
    PARTIAL: RX_STATUS.PARTIAL,
    CANCELLED: RX_STATUS.CANCELLED,
  };

  private clinicAge(birth: string | null): number | null {
    if (!birth) return null;
    const b = new Date(birth + 'T00:00:00Z');
    const t = new Date(today() + 'T00:00:00Z');
    let age = t.getUTCFullYear() - b.getUTCFullYear();
    const m = t.getUTCMonth() - b.getUTCMonth();
    if (m < 0 || (m === 0 && t.getUTCDate() < b.getUTCDate())) age -= 1;
    return age >= 0 ? age : null;
  }

  /**
   * GET /rx — pharmacy queue (perm 'rx': admin, pharmacist).
   * Keyset envelope, oldest first (frontend: rx.js render() sorts active by created asc).
   * Default statuses: 'جديدة' + 'مصروفة جزئياً'; status='all' -> all non-cancelled statuses.
   */
  async queue(status?: string, cursor?: string, limit?: string) {
    const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const allowed = [RX_STATUS.NEW, RX_STATUS.PARTIAL, RX_STATUS.DISPENSED, RX_STATUS.CANCELLED];
    let statuses: string[];
    if (status === 'all') statuses = allowed;
    else if (status) {
      if (!allowed.includes(status as (typeof allowed)[number])) throw new BadRequestException({ code: 'bad_status' });
      statuses = [status];
    } else statuses = [RX_STATUS.NEW, RX_STATUS.PARTIAL];

    const params: unknown[] = [statuses];
    let where = `p.status = ANY($1::text[])`;
    if (cursor) {
      let c: { createdAt: string; id: number };
      try {
        const raw = Buffer.from(cursor, 'base64url').toString('utf8');
        c = JSON.parse(raw) as { createdAt: string; id: number };
        if (typeof c.createdAt !== 'string' || typeof c.id !== 'number') throw new Error('bad');
      } catch {
        throw new BadRequestException({ code: 'bad_cursor' });
      }
      params.push(c.createdAt, c.id);
      where += ` AND (p.created_at::text > $2 OR (p.created_at::text = $2 AND p.id > $3))`;
    }
    params.push(lim + 1);
    const limitIdx = params.length;
    const rows = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT p.*,
              v.diagnosis AS visit_diagnosis,
              pat.name AS patient_name, pat.birth AS patient_birth, pat.gender AS patient_gender, pat.allergies AS patient_allergies,
              d.name AS doctor_name,
              p.created_at::text AS created_at_text
         FROM prescriptions p
         JOIN visits v ON v.id = p.visit_id
         LEFT JOIN patients pat ON pat.id = p.patient_id
         LEFT JOIN doctors d ON d.id = p.doctor_id
        WHERE ${where}
        ORDER BY p.created_at ASC, p.id ASC
        LIMIT $${limitIdx}`,
      params,
    );
    const hasMore = rows.length > lim;
    const items = (hasMore ? rows.slice(0, lim) : rows).map((r) => this.shapeQueueItem(r));
    const lastRow = hasMore ? rows[lim - 1] : rows[rows.length - 1];
    const nextCursor =
      hasMore && lastRow ? Buffer.from(JSON.stringify({ createdAt: lastRow.created_at_text, id: lastRow.id })).toString('base64url') : null;
    return { items, nextCursor };
  }

  private shapeQueueItem(r: Record<string, unknown>) {
    const filteredVisit = filterFields('visit', UserRole.PHARMACIST, { diagnosis: r.visit_diagnosis }) as { diagnosis?: string | null };
    return {
      id: r.id,
      visitId: r.visit_id,
      date: r.date,
      status: r.status,
      doctorName: r.doctor_name,
      patient: {
        name: r.patient_name,
        age: this.clinicAge(r.patient_birth as string | null),
        gender: r.patient_gender,
        allergies: r.patient_allergies,
      },
      diagnosis: filteredVisit.diagnosis ?? null,
      patientId: r.patient_id,
      doctorId: r.doctor_id,
      payNotified: r.pay_notified === true,
      dispensedBy: r.dispensed_by,
      dispensedAt: r.dispensed_at,
      version: r.version,
      items: r.items,
      createdAt: r.created_at,
    };
  }

  /**
   * GET /visits/:id/rx — prescriptions for a visit (perm 'visit': doctor own / admin).
   */
  async listForVisit(visitId: number, user: AuthedUser) {
    const visit = await this.ds.getRepository(Visit).findOne({ where: { id: visitId } });
    if (!visit) throw new NotFoundException();
    if (user.role === UserRole.DOCTOR && visit.doctorId !== user.doctorId) throw new NotFoundException();
    const rxs = await this.rx.find({ where: { visitId }, order: { createdAt: 'ASC', id: 'ASC' } });
    return rxs;
  }

  /**
   * POST /rx/:id/dispense — FIFO dispensing (step 23).
   * Idempotency-Key header is REQUIRED.
   */
  async dispense(rxId: number, body: { items?: unknown; confirmAllergy?: unknown }, userId: number, idempotencyKey: string | undefined) {
    if (!idempotencyKey) throw new BadRequestException({ code: 'bad_idempotency_key' });
    const validatedKey = this.idempotency.validateKey(idempotencyKey);

    // validate body
    const rawItems = body?.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1) throw new BadRequestException({ code: 'rx_bad_items' });
    const dispenseItems: Array<{ medicineId: number; qty: number }> = [];
    const seen = new Set<number>();
    for (const raw of rawItems) {
      if (typeof raw !== 'object' || raw === null) throw new BadRequestException({ code: 'rx_bad_items' });
      const r = raw as { medicineId?: unknown; qty?: unknown };
      const medicineId = Number(r.medicineId);
      const qty = Number(r.qty);
      if (!Number.isInteger(medicineId) || medicineId <= 0) throw new BadRequestException({ code: 'rx_bad_items' });
      if (!Number.isInteger(qty) || qty < 1) throw new BadRequestException({ code: 'bad_qty' });
      if (seen.has(medicineId)) throw new BadRequestException({ code: 'rx_duplicate_medicine' });
      seen.add(medicineId);
      dispenseItems.push({ medicineId, qty });
    }

    const doWork = async (manager: EntityManager) => {
      const rxRepo = manager.getRepository(Prescription);
      const medRepo = manager.getRepository(Medicine);
      const batchRepo = manager.getRepository(MedBatch);
      const movRepo = manager.getRepository(StockMovement);
      const notifRepo = manager.getRepository(Notification);
      const patientRepo = manager.getRepository(Patient);

      // 1. lock the prescription
      const pres = await rxRepo.createQueryBuilder('p').setLock('pessimistic_write').where('p.id = :id', { id: rxId }).getOne();
      if (!pres) throw new NotFoundException({ code: 'rx_not_found' });
      if (pres.status === RX_STATUS.CANCELLED || pres.status === RX_STATUS.DISPENSED) {
        throw new ConflictException({ code: 'rx_not_dispensable' });
      }

      const visit = await manager.getRepository(Visit).findOne({ where: { id: pres.visitId } });
      if (!visit) throw new NotFoundException();
      const patient = visit.patientId ? await patientRepo.findOne({ where: { id: visit.patientId } }) : null;

      // validate qty <= remaining undispensed for each item
      for (const di of dispenseItems) {
        const rxItem = pres.items.find((i) => i.medicineId === di.medicineId);
        if (!rxItem) throw new BadRequestException({ code: 'rx_bad_items' });
        const remaining = rxItem.qty - rxItem.dispensed;
        if (di.qty > remaining) throw new BadRequestException({ code: 'bad_qty' });
      }

      // allergy check
      const allergyHits: Array<{ medicineId: number; key: string }> = [];
      for (const di of dispenseItems) {
        const med = await medRepo.findOne({ where: { id: di.medicineId } });
        if (!med) throw new NotFoundException({ code: 'medicine_not_found' });
        for (const key of allergyHitsFor(patient?.allergies, med.allergyKeys)) {
          allergyHits.push({ medicineId: di.medicineId, key });
        }
      }
      if (allergyHits.length > 0 && body.confirmAllergy !== true) {
        throw new ConflictException({ code: 'allergy_confirm_required', details: { hits: allergyHits } });
      }

      // 2. FIFO consumption: for each item (ascending medicineId), lock non-expired batches
      const sortedDispense = [...dispenseItems].sort((a, b) => a.medicineId - b.medicineId);
      const todayStr = today();

      // Pre-check sufficient stock
      for (const di of sortedDispense) {
        const batches = await batchRepo
          .createQueryBuilder('b')
          .setLock('pessimistic_write')
          .where('b.medicine_id = :mid AND b.qty > 0 AND b.expiry >= :today', { mid: di.medicineId, today: todayStr })
          .orderBy('b.expiry', 'ASC')
          .addOrderBy('b.id', 'ASC')
          .getMany();
        const available = batches.reduce((s, b) => s + b.qty, 0);
        if (available < di.qty) {
          throw new ConflictException({ code: 'insufficient_stock', details: { medicineId: di.medicineId, available, requested: di.qty } });
        }
      }

      // Consume
      const consumedByMedicine = new Map<number, Array<{ batchId: number; lot: string; qty: number }>>();
      const consumedQtyByMedicine = new Map<number, number>();
      for (const di of sortedDispense) {
        const batches = await batchRepo
          .createQueryBuilder('b')
          .setLock('pessimistic_write')
          .where('b.medicine_id = :mid AND b.qty > 0 AND b.expiry >= :today', { mid: di.medicineId, today: todayStr })
          .orderBy('b.expiry', 'ASC')
          .addOrderBy('b.id', 'ASC')
          .getMany();
        let left = di.qty;
        const consumed: Array<{ batchId: number; lot: string; qty: number }> = [];
        for (const b of batches) {
          if (left <= 0) break;
          const take = Math.min(left, b.qty);
          b.qty -= take;
          await batchRepo.save(b);
          consumed.push({ batchId: b.id, lot: b.lot, qty: take });
          left -= take;
        }
        consumedByMedicine.set(di.medicineId, consumed);
        consumedQtyByMedicine.set(di.medicineId, di.qty);
      }

      // 4. stock_movements + recompute medicines.stock
      const lowStockEvents: Array<{ medicineId: number; stock: number; minStock: number }> = [];
      for (const di of sortedDispense) {
        const consumed = consumedByMedicine.get(di.medicineId)!;
        for (const c of consumed) {
          await movRepo.save(
            movRepo.create({ medicineId: di.medicineId, batchId: c.batchId, kind: 'dispense', qty: c.qty, refId: rxId, userId }),
          );
        }
        const med = await medRepo.findOne({ where: { id: di.medicineId } });
        if (med) {
          const before = med.stock;
          const sumRow = await manager.query<Array<{ s: string }>>(
            `SELECT COALESCE(SUM(qty),0)::text AS s FROM med_batches WHERE medicine_id = $1`,
            [di.medicineId],
          );
          med.stock = Number(sumRow?.[0]?.s ?? 0);
          await medRepo.save(med);
          if (before > med.minStock && med.stock <= med.minStock) {
            lowStockEvents.push({ medicineId: med.id, stock: med.stock, minStock: med.minStock });
          }
        }
      }

      // 5. update prescription items
      const rxLines: Array<{ medicineId: number; description: string; qty: number; price: string }> = [];
      for (const di of dispenseItems) {
        const rxItem = pres.items.find((i) => i.medicineId === di.medicineId)!;
        rxItem.dispensed += di.qty;
        rxItem.batches = rxItem.batches.concat(consumedByMedicine.get(di.medicineId)!);
        // cumulative dispensed line for the invoice
        if (rxItem.dispensed > 0) {
          rxLines.push({ medicineId: rxItem.medicineId, description: rxItem.name, qty: rxItem.dispensed, price: rxItem.price });
        }
      }
      const allDone = pres.items.every((i) => i.dispensed >= i.qty);
      pres.status = allDone ? RX_STATUS.DISPENSED : RX_STATUS.PARTIAL;
      pres.dispensedBy = userId;
      pres.dispensedAt = new Date();
      pres.version = (pres.version || 1) + 1;
      await rxRepo.save(pres);

      // 6. rebuild invoice rx lines
      await this.invoices.rebuildAutoLines(
        manager,
        pres.visitId,
        'rx',
        rxLines.map((l) => ({
          description: l.description,
          medicineId: l.medicineId,
          qty: l.qty,
          price: l.price,
        })),
      );

      // 7. notifications
      await notifRepo.save(
        notifRepo.create({
          type: 'rx_dispensed',
          targetRole: UserRole.DOCTOR,
          payload: { rxId: pres.id, visitId: pres.visitId, dispensedBy: userId },
        }),
      );
      for (const ev of lowStockEvents) {
        await notifRepo.save(
          notifRepo.create({
            type: 'low_stock',
            targetRole: UserRole.PHARMACIST,
            payload: { medicineId: ev.medicineId, stock: ev.stock, minStock: ev.minStock },
          }),
        );
      }

      return pres;
    };

    const result = await this.ds.transaction(async (manager) => {
      return this.idempotency.run(
        manager,
        { key: validatedKey, endpoint: `POST /rx/${rxId}/dispense`, userId, payload: body },
        async () => {
          const pres = await doWork(manager);
          return { status: 200, body: pres };
        },
      );
    });

    const pres = result.body as Prescription;

    // realtime after commit
    this.realtime.broadcastUpsert('prescriptions', {
      id: pres.id,
      visitId: pres.visitId,
      patientId: pres.patientId,
      doctorId: pres.doctorId,
      date: pres.date,
      status: pres.status,
      items: pres.items,
      version: pres.version,
      createdAt: pres.createdAt,
    });
    // notify doctor via broadcastToRoles (rx_dispensed)
    this.realtime.broadcastToRoles([UserRole.DOCTOR], 'rx:dispensed', { rxId: pres.id, visitId: pres.visitId });

    return pres;
  }

  /**
   * POST /rx/:id/cancel (step 24). Only while status='جديدة' (nothing dispensed).
   */
  async cancel(rxId: number, reason: string, user: AuthedUser) {
    const trimmed = typeof reason === 'string' ? reason.trim() : '';
    if (trimmed.length < 3 || trimmed.length > 200) throw new BadRequestException({ code: 'rx_bad_reason' });

    // who may cancel: doctor owner or pharmacist/admin (rx.cancel perm). Already gated by @Perm.
    // The status check and the write must share one locked transaction so a
    // concurrent dispense cannot consume stock after the cancel succeeds.
    const pres = await this.ds.transaction(async (manager) => {
      const rxRepo = manager.getRepository(Prescription);
      const locked = await rxRepo.createQueryBuilder('p').setLock('pessimistic_write').where('p.id = :id', { id: rxId }).getOne();
      if (!locked) throw new NotFoundException({ code: 'rx_not_found' });
      if (user.role === UserRole.DOCTOR && locked.doctorId !== user.doctorId) throw new NotFoundException();
      if (locked.status !== RX_STATUS.NEW) throw new ConflictException({ code: 'rx_has_dispensed' });
      locked.status = RX_STATUS.CANCELLED;
      locked.version = (locked.version || 1) + 1;
      await rxRepo.save(locked);
      // remove rx lines from an OPEN invoice
      await this.invoices.rebuildAutoLines(manager, locked.visitId, 'rx', []);
      // notification to the other party
      const notifRepo = manager.getRepository(Notification);
      const targetRole = user.role === UserRole.DOCTOR ? UserRole.PHARMACIST : UserRole.DOCTOR;
      await notifRepo.save(
        notifRepo.create({
          type: 'rx_cancelled',
          targetRole,
          payload: { rxId: locked.id, visitId: locked.visitId, reason: trimmed, cancelledBy: user.id },
        }),
      );
      return locked;
    });

    // audit via Logger (no audit_log table)
    // eslint-disable-next-line no-console
    console.log(`rx.cancel rxId=${rxId} by=${user.id} reason=${trimmed}`);

    // realtime after commit
    this.realtime.broadcastUpsert('prescriptions', {
      id: pres.id,
      visitId: pres.visitId,
      patientId: pres.patientId,
      doctorId: pres.doctorId,
      date: pres.date,
      status: pres.status,
      items: pres.items,
      version: pres.version,
      createdAt: pres.createdAt,
    });

    return pres;
  }

  /**
   * GET /rx/:id/labels (step 25) — pharmacist/admin only. Only dispensed items.
   */
  async labels(rxId: number) {
    const pres = await this.ds.getRepository(Prescription).findOne({ where: { id: rxId } });
    if (!pres) throw new NotFoundException({ code: 'rx_not_found' });
    if (pres.status !== RX_STATUS.DISPENSED && pres.status !== RX_STATUS.PARTIAL) {
      // labels only for dispensed prescriptions
    }
    const patient = pres.patientId ? await this.ds.getRepository(Patient).findOne({ where: { id: pres.patientId } }) : null;
    const patientName = patient?.name ?? '';
    const labels: Array<Record<string, unknown>> = [];
    for (const it of pres.items) {
      if (!it.dispensed || it.dispensed <= 0) continue;
      const dosageText = `${it.units || 1} × ${it.freq} — ${it.days} يوم`;
      const lot = (it.batches || [])
        .map((b) => b.lot)
        .filter(Boolean)
        .join(', ');
      labels.push({
        patientName,
        medicine: it.name,
        strength: it.strength,
        form: it.form,
        dosageText,
        days: it.days,
        note: it.note,
        dispensedAt: pres.dispensedAt,
        lot,
      });
    }
    return labels;
  }

  /**
   * GET /rx/:id/print (step 25) — admin, pharmacist, doctor (own only).
   */
  async print(rxId: number, user: AuthedUser) {
    const pres = await this.ds.getRepository(Prescription).findOne({ where: { id: rxId } });
    if (!pres) throw new NotFoundException({ code: 'rx_not_found' });
    if (user.role === UserRole.DOCTOR && pres.doctorId !== user.doctorId) throw new NotFoundException();

    const visit = await this.ds.getRepository(Visit).findOne({ where: { id: pres.visitId } });
    const patient = pres.patientId ? await this.ds.getRepository(Patient).findOne({ where: { id: pres.patientId } }) : null;
    const doctor = pres.doctorId ? await this.ds.getRepository(Doctor).findOne({ where: { id: pres.doctorId } }) : null;
    const brand = await this.ds.query<Array<{ value: Record<string, unknown> }>>(`SELECT value FROM app_settings WHERE key = 'brand'`);
    const brandVal = brand?.[0]?.value ?? {};

    const filteredPatient = patient ? filterFields('patient', user.role, patient) : null;
    const filteredVisit = visit ? (filterFields('visit', user.role, visit) as { diagnosis?: string | null }) : null;

    // audit
    // eslint-disable-next-line no-console
    console.log(`rx.print rxId=${rxId} by=${user.id} role=${user.role}`);

    return {
      clinic: { name: brandVal.name ?? null, logo: brandVal.logo ?? null, open: brandVal.open ?? null, close: brandVal.close ?? null },
      doctor: doctor ? { id: doctor.id, name: doctor.name } : null,
      patient: filteredPatient,
      diagnosis: filteredVisit?.diagnosis ?? null,
      items: pres.items,
      status: pres.status,
      date: pres.date,
    };
  }

  private validateItem(raw: unknown): { medicineId: number; units: number; freq: number; days: number; note: string | null } {
    if (typeof raw !== 'object' || raw === null) throw new BadRequestException({ code: 'rx_bad_items' });
    const it = raw as RxItemInput;
    // the client may not send the total quantity: it is computed server-side
    if (it.qty !== undefined && it.qty !== null) throw new BadRequestException({ code: 'rx_client_qty' });

    const medicineId = Number(it.medicineId);
    if (!Number.isInteger(medicineId) || medicineId <= 0) throw new BadRequestException({ code: 'rx_bad_items' });

    const units = Number(it.units);
    const freq = Number(it.freq);
    const days = Number(it.days);
    if (!Number.isInteger(units) || units < 1 || units > RX_LIMITS.MAX_UNITS) {
      throw new BadRequestException({ code: 'rx_bad_dose' });
    }
    if (!Number.isInteger(freq) || freq < 1 || freq > RX_LIMITS.MAX_FREQ) {
      throw new BadRequestException({ code: 'rx_bad_dose' });
    }
    if (!Number.isInteger(days) || days < 1 || days > RX_LIMITS.MAX_DAYS) {
      throw new BadRequestException({ code: 'rx_bad_dose' });
    }
    if (units * freq * days > RX_LIMITS.MAX_QTY) throw new BadRequestException({ code: 'rx_bad_dose' });

    let note: string | null = null;
    if (it.note !== undefined && it.note !== null) {
      if (typeof it.note !== 'string') throw new BadRequestException({ code: 'rx_bad_dose' });
      const trimmed = it.note.trim();
      if (trimmed.length > RX_LIMITS.MAX_NOTE) throw new BadRequestException({ code: 'rx_bad_dose' });
      note = trimmed ? trimmed : null;
    }

    return { medicineId, units, freq, days, note };
  }

  async listPanel(user: AuthedUser) {
    const where = user.role === UserRole.DOCTOR && user.doctorId ? { doctorId: user.doctorId } : {};
    return this.rx.find({ where, order: { id: 'ASC' }, take: 1000 });
  }
  /** Panel PATCH: payNotified flag, or pharmacist substitution of item medicines. */
  async patchPanel(id: number, body: Record<string, unknown>, user: AuthedUser) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Prescription);
      const pres = await repo.createQueryBuilder('p').setLock('pessimistic_write').where('p.id=:id', { id }).getOne();
      if (!pres) throw new NotFoundException();
      if (user.role === UserRole.DOCTOR && pres.doctorId !== user.doctorId) throw new NotFoundException();
      if (body.payNotified !== undefined) pres.payNotified = body.payNotified === true;
      if (Array.isArray(body.items)) {
        if (pres.status === RX_STATUS.CANCELLED || pres.status === RX_STATUS.DISPENSED) throw new ConflictException({ code: 'rx_closed' });
        const items = body.items as Array<Record<string, unknown>>;
        if (items.length !== pres.items.length) throw new BadRequestException({ code: 'rx_bad_items' });
        const next = [] as typeof pres.items;
        for (let i = 0; i < items.length; i++) {
          const cur = pres.items[i];
          const medId = Number(items[i].med ?? items[i].medicineId ?? cur.medicineId);
          if (medId === cur.medicineId) {
            next.push(cur);
            continue;
          }
          const med = await m.getRepository(Medicine).findOne({ where: { id: medId } });
          if (!med || !med.active) throw new NotFoundException({ code: 'medicine_not_found' });
          next.push({
            ...cur,
            medicineId: med.id,
            name: med.name,
            strength: med.strength,
            form: med.form,
            // substitution keeps the original price (panel rx.js rule)
          });
        }
        pres.items = next;
      }
      pres.version = (pres.version || 1) + 1;
      return repo.save(pres);
    });
  }
}
