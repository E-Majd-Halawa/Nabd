import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { Prescription } from './prescription.entity';
import { Visit, Patient, RxItem, VISIT_STATUS } from '../../entities/clinical.entities';
import { Medicine, Notification } from '../../entities/ops.entities';
import { UserRole } from '../../entities/core.entities';
import { AuthedUser } from '../../common/request.types';
import { norm } from '../../common/text';
import { today } from '../../common/dates';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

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

    return saved;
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
}
