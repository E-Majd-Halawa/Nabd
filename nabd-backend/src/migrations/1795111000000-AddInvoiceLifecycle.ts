import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInvoiceLifecycle1795111000000 implements MigrationInterface {
  name = 'AddInvoiceLifecycle1795111000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "patient_id" int NULL`);
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "discount" numeric(12,2) NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "refunded" numeric(12,2) NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "closed_at" timestamp NULL`);
    await queryRunner.query(`ALTER TABLE "invoices" ADD COLUMN "closed_by" int NULL`);
    await queryRunner.query(
      `UPDATE "invoices" i SET "patient_id" = v."patient_id" FROM "visits" v WHERE i."visit_id" = v."id" AND i."patient_id" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "closed_by"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "closed_at"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "refunded"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "discount"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "patient_id"`);
  }
}
