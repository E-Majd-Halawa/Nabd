import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPatientPhoneIndex1795090062254 implements MigrationInterface {
  name = 'AddPatientPhoneIndex1795090062254';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_patient_phone" ON "patients" ("phone") WHERE phone IS NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."uq_patient_phone"`);
  }
}
