import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { APPT_STATUSES } from '../appointments/transitions';
import { VISIT_STATUS } from '../entities/clinical.entities';
import { today as clinicTodayFn, CLINIC_TZ } from '../common/dates';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

interface ApptRow {
  status: string;
  source: string;
  n: string | number;
}
interface VisitRow {
  status: string;
  n: string | number;
}
interface PayRow {
  method: string;
  s: string | number;
}
interface SumRow {
  s: string | number;
}
interface ApptDocRow {
  doctor_id: number;
  n: string | number;
}
interface VisitDocRow {
  doctor_id: number;
  n: string | number;
}
interface InvDocRow {
  doctor_id: number | null;
  s: string | number;
}
interface DocRow {
  id: number;
  name: string;
}
interface InvAggRow {
  n: string | number;
  s: string | number;
}

@Injectable()
export class ReportsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async daily(dateParam?: string) {
    const date = dateParam ? dateParam : clinicTodayFn();
    if (!isValidDate(date)) throw new BadRequestException({ code: 'bad_date' });

    const tz = CLINIC_TZ;

    // Appointments
    const apptRows = await this.ds.query<ApptRow[]>(
      `SELECT status, source, count(*)::int AS n FROM appointments WHERE date = $1 GROUP BY status, source`,
      [date],
    );
    const byStatus: Record<string, number> = {};
    for (const s of APPT_STATUSES) byStatus[s] = 0;
    let total = 0;
    let online = 0;
    let staff = 0;
    for (const r of apptRows) {
      const n = Number(r.n);
      total += n;
      byStatus[r.status] = (byStatus[r.status] || 0) + n;
      if (r.source === 'online') online += n;
      else staff += n;
    }

    // Visits (by startedAt clinic day)
    const visitRows = await this.ds.query<VisitRow[]>(
      `SELECT status, count(*)::int AS n FROM visits
       WHERE (started_at AT TIME ZONE $2)::date = $1::date
       GROUP BY status`,
      [date, tz],
    );
    let started = 0;
    let completed = 0;
    for (const r of visitRows) {
      const n = Number(r.n);
      started += n;
      if (r.status === VISIT_STATUS.DONE) completed += n;
    }

    // Billing: invoices created on clinic day (SQL aggregation)
    const invAgg = await this.ds.query<InvAggRow[]>(
      `SELECT COUNT(*)::int AS n, COALESCE(SUM(total),0)::numeric AS s
       FROM invoices
       WHERE (created_at AT TIME ZONE $2)::date = $1::date`,
      [date, tz],
    );
    const invoices = Number(invAgg?.[0]?.n ?? 0);
    const billed = round2(Number(invAgg?.[0]?.s ?? 0));

    // billed per doctor (SQL aggregation)
    const invDocRows = await this.ds.query<InvDocRow[]>(
      `SELECT COALESCE(v.doctor_id, 0)::int AS doctor_id, COALESCE(SUM(i.total),0)::numeric AS s
       FROM invoices i
       LEFT JOIN visits v ON v.id = i.visit_id
       WHERE (i.created_at AT TIME ZONE $2)::date = $1::date
       GROUP BY COALESCE(v.doctor_id, 0)`,
      [date, tz],
    );

    // collected / refunded / expenses by createdAt clinic day
    const payRows = await this.ds.query<PayRow[]>(
      `SELECT method, COALESCE(SUM(amount),0)::numeric AS s FROM payments
       WHERE (created_at AT TIME ZONE $2)::date = $1::date
       GROUP BY method`,
      [date, tz],
    );
    const byMethod: Record<string, number> = {};
    let collected = 0;
    for (const r of payRows) {
      const v = round2(Number(r.s));
      byMethod[r.method] = v;
      collected += v;
    }
    collected = round2(collected);

    const refRow = await this.ds.query<SumRow[]>(
      `SELECT COALESCE(SUM(amount),0)::numeric AS s FROM refunds
       WHERE (created_at AT TIME ZONE $2)::date = $1::date`,
      [date, tz],
    );
    const refunded = round2(Number(refRow?.[0]?.s ?? 0));

    const expRow = await this.ds.query<SumRow[]>(
      `SELECT COALESCE(SUM(amount),0)::numeric AS s FROM expenses
       WHERE (created_at AT TIME ZONE $2)::date = $1::date`,
      [date, tz],
    );
    const expenses = round2(Number(expRow?.[0]?.s ?? 0));

    const netCash = round2(collected - refunded - expenses);

    // outstanding: sum of positive totals on invoices created that clinic day
    const outRow = await this.ds.query<SumRow[]>(
      `SELECT COALESCE(SUM(total),0)::numeric AS s FROM invoices
       WHERE (created_at AT TIME ZONE $2)::date = $1::date
         AND total::numeric > 0`,
      [date, tz],
    );
    const outstanding = round2(Number(outRow?.[0]?.s ?? 0));

    const discounts = 0;

    // byDoctor
    const docMap = new Map<number, { doctorId: number; doctorName: string; appointments: number; completed: number; billed: number }>();
    const apptDocRows = await this.ds.query<ApptDocRow[]>(
      `SELECT doctor_id, count(*)::int AS n FROM appointments WHERE date = $1 GROUP BY doctor_id`,
      [date],
    );
    for (const r of apptDocRows) {
      const did = Number(r.doctor_id);
      if (!docMap.has(did)) docMap.set(did, { doctorId: did, doctorName: '', appointments: 0, completed: 0, billed: 0 });
      docMap.get(did)!.appointments += Number(r.n);
    }
    const visitDocRows = await this.ds.query<VisitDocRow[]>(
      `SELECT doctor_id, count(*)::int AS n FROM visits
       WHERE (started_at AT TIME ZONE $2)::date = $1::date
         AND status = $3
       GROUP BY doctor_id`,
      [date, tz, VISIT_STATUS.DONE],
    );
    for (const r of visitDocRows) {
      const did = Number(r.doctor_id);
      if (!docMap.has(did)) docMap.set(did, { doctorId: did, doctorName: '', appointments: 0, completed: 0, billed: 0 });
      docMap.get(did)!.completed += Number(r.n);
    }
    for (const r of invDocRows) {
      const did = r.doctor_id !== null ? Number(r.doctor_id) : 0;
      if (!docMap.has(did)) docMap.set(did, { doctorId: did, doctorName: '', appointments: 0, completed: 0, billed: 0 });
      docMap.get(did)!.billed += Number(r.s);
    }
    const doctorIds = [...docMap.keys()].filter((d) => d !== 0);
    if (doctorIds.length) {
      const docs = await this.ds.query<DocRow[]>(`SELECT id, name FROM doctors WHERE id = ANY($1::int[])`, [doctorIds]);
      const nameMap = new Map<number, string>();
      for (const d of docs) nameMap.set(Number(d.id), d.name);
      for (const [did, entry] of docMap) {
        entry.doctorName = nameMap.get(did) || '';
      }
    }
    for (const entry of docMap.values()) {
      entry.billed = round2(entry.billed);
    }

    const byDoctor = [...docMap.values()].sort((a, b) => a.doctorId - b.doctorId);

    return {
      date,
      appointments: {
        total,
        byStatus,
        online,
        staff,
      },
      visits: {
        started,
        completed,
      },
      billing: {
        invoices,
        billed,
        discounts,
        collected,
        refunded,
        expenses,
        netCash,
        outstanding,
      },
      payments: {
        byMethod,
      },
      byDoctor,
    };
  }
}
