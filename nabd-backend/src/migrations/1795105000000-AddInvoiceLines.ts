import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Step 23 (P4.5) — invoice lines + situation tracking.
 * - invoices.sum / invoices.net / invoices.situation (open 'مفتوحة' / closed 'مغلقة').
 * - invoice_lines: one row per auto line (src in 'visit'|'rx'|'lab').
 * - backfill sum/net from the existing total for invoices created before this migration.
 */
export class AddInvoiceLines1795105000000 implements MigrationInterface {
  name = 'AddInvoiceLines1795105000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "sum" numeric(12,2) NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "net" numeric(12,2) NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "situation" varchar NOT NULL DEFAULT 'مفتوحة'`);
    await queryRunner.query(`UPDATE "invoices" SET "sum" = "total", "net" = "total"`);
    await queryRunner.query(`
      CREATE TABLE "invoice_lines" (
        "id" serial PRIMARY KEY,
        "invoice_id" int NOT NULL,
        "src" varchar NOT NULL,
        "description" text,
        "medicine_id" int,
        "qty" int,
        "price" numeric(12,2),
        "total" numeric(12,2) NOT NULL DEFAULT 0,
        "created_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "idx_invoice_lines_invoice" ON "invoice_lines" ("invoice_id")`);
    await queryRunner.query(`CREATE INDEX "idx_invoice_lines_invoice_src" ON "invoice_lines" ("invoice_id", "src")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "invoice_lines"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN IF EXISTS "situation"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN IF EXISTS "net"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN IF EXISTS "sum"`);
  }
}
