import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { IntegrityReport } from '../entities/integrity.entity';

@Injectable()
export class IntegrityService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async run(): Promise<{ ok: boolean; findings: Array<{ check: string; details: string }> }> {
    const findings: Array<{ check: string; details: string }> = [];

    // Check 1: invoice net = sum - discount + refunded (simplified)
    const invoiceFindings = await this.ds.query<Array<{ id: number }>>(
      `SELECT id FROM invoices WHERE ABS((sum::numeric - discount::numeric) - net::numeric) > 0.001`,
    );
    for (const r of invoiceFindings || []) {
      findings.push({ check: 'invoice_net', details: `Invoice ${r.id}: net mismatch` });
    }

    // Check 2: negative stock
    const negStock = await this.ds.query<Array<{ id: number }>>(`SELECT id FROM medicines WHERE stock < 0`);
    for (const r of negStock || []) {
      findings.push({ check: 'negative_stock', details: `Medicine ${r.id}: negative stock` });
    }

    // Check 3: negative batch qty
    const negBatch = await this.ds.query<Array<{ id: number }>>(`SELECT id FROM med_batches WHERE qty < 0`);
    for (const r of negBatch || []) {
      findings.push({ check: 'negative_batch', details: `Batch ${r.id}: negative qty` });
    }

    const ok = findings.length === 0;

    // Store report
    await this.ds.getRepository(IntegrityReport).save(this.ds.getRepository(IntegrityReport).create({ ok, findings }));

    return { ok, findings };
  }
}
