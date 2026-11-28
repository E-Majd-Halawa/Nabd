import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Invoice } from '../entities/clinical.entities';

/**
 * Pure invoice-line calculator (step 23).
 *
 * Given a list of line totals (each may be provided as `total` or as `qty * price`),
 * returns the rounded `sum` and `net` (2 decimals). Used by `rebuildAutoLines` and
 * unit-tested for floating-point edge cases (0.1+0.2, 33.335, ...).
 */
export function computeInvoiceTotals(
  lines: Array<{ qty?: number | string | null; price?: number | string | null; total?: number | string | null }>,
): { sum: string; net: string } {
  let acc = 0;
  for (const l of lines) {
    let lineTotal: number;
    if (l.total !== undefined && l.total !== null) {
      lineTotal = Number(l.total);
    } else {
      lineTotal = Number(l.qty ?? 0) * Number(l.price ?? 0);
    }
    acc += lineTotal;
  }
  const rounded = Math.round(acc * 100) / 100;
  const s = rounded.toFixed(2);
  return { sum: s, net: s };
}

@Injectable()
export class InvoicesService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Pure calculator exposed for unit tests and reuse. */
  static computeTotals = computeInvoiceTotals;

  /**
   * Rebuilds the auto lines for one source (`visit`/`rx`/`lab`) of an invoice.
   * Replaces ONLY the lines of that `src`, recomputes sum/net with 2-decimal rounding,
   * bumps `version`. Does NOTHING if the invoice `situation = 'مغلقة'` (closed).
   */
  async rebuildAutoLines(
    tx: EntityManager,
    visitId: number,
    src: 'visit' | 'rx' | 'lab',
    lines: Array<{
      description?: string | null;
      medicineId?: number | null;
      qty?: number;
      price?: number | string;
      total?: number | string;
    }>,
  ): Promise<void> {
    const invRepo = tx.getRepository(Invoice);
    const inv = await invRepo.createQueryBuilder('i').setLock('pessimistic_write').where('i.visit_id = :visitId', { visitId }).getOne();
    if (!inv) return;
    if (inv.situation === 'مغلقة') return;

    // replace lines of this src
    await tx.query(`DELETE FROM invoice_lines WHERE invoice_id = $1 AND src = $2`, [inv.id, src]);
    for (const l of lines) {
      const lineTotal =
        l.total !== undefined && l.total !== null
          ? Math.round(Number(l.total) * 100) / 100
          : Math.round(Number(l.qty ?? 0) * Number(l.price ?? 0) * 100) / 100;
      await tx.query(
        `INSERT INTO invoice_lines (invoice_id, src, description, medicine_id, qty, price, total)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          inv.id,
          src,
          l.description ?? null,
          l.medicineId ?? null,
          l.qty ?? null,
          l.price !== undefined ? Number(l.price).toFixed(2) : null,
          lineTotal.toFixed(2),
        ],
      );
    }

    // recompute sum/net from ALL lines
    const allRows = await tx.query<Array<{ total: string }>>(`SELECT total FROM invoice_lines WHERE invoice_id = $1`, [inv.id]);
    const totals = computeInvoiceTotals(allRows.map((r) => ({ total: r.total })));
    inv.sum = totals.sum;
    inv.net = totals.net;
    inv.total = totals.net;
    inv.version = (inv.version || 1) + 1;
    await invRepo.save(inv);
  }
}
