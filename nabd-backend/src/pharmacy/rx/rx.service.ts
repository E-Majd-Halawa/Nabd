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
import { filterFields } from '../../common/permissions';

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
      hasMore && lastRow
        ? Buffer.from(JSON.stringify({ createdAt: lastRow.created_at_text, id: lastRow.id })).toString('base64url')
        : null;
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
