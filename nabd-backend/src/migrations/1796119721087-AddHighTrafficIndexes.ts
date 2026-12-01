import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddHighTrafficIndexes1796119721087 implements MigrationInterface {
  name = 'AddHighTrafficIndexes1796119721087';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX "idx_appt_doctor_date" ON "appointments" ("doctor_id", "date") `);
    await queryRunner.query(`CREATE INDEX "idx_invoices_patient_id" ON "invoices" ("patient_id") `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_invoices_patient_id"`);
    await queryRunner.query(`DROP INDEX "public"."idx_appt_doctor_date"`);
  }
}
