import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Real payment persistence (P0): link each payment row to its invoice/patient/user.
 * Existing report-only rows keep NULL links and remain valid.
 */
export class AddPaymentPersistence1796125000000 implements MigrationInterface {
  name = 'AddPaymentPersistence1796125000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" ADD COLUMN "invoice_id" int NULL`);
    await queryRunner.query(`ALTER TABLE "payments" ADD COLUMN "patient_id" int NULL`);
    await queryRunner.query(`ALTER TABLE "payments" ADD COLUMN "user_id" int NULL`);
    await queryRunner.query(`ALTER TABLE "payments" ADD COLUMN "note" varchar(255) NULL`);
    await queryRunner.query(`CREATE INDEX "idx_payments_invoice_id" ON "payments" ("invoice_id")`);
    await queryRunner.query(`CREATE INDEX "idx_payments_created_at" ON "payments" ("created_at")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_payments_created_at"`);
    await queryRunner.query(`DROP INDEX "public"."idx_payments_invoice_id"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "note"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "user_id"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "patient_id"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "invoice_id"`);
  }
}
