import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAppointmentPaginationIndexes1795093000000 implements MigrationInterface {
  name = 'AddAppointmentPaginationIndexes1795093000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX "idx_appt_date_time_id" ON "appointments" ("date", "time", "id")`);
    await queryRunner.query(`CREATE INDEX "idx_appt_patient_id" ON "appointments" ("patient_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_appt_patient_id"`);
    await queryRunner.query(`DROP INDEX "public"."idx_appt_date_time_id"`);
  }
}
