import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Patient national id (P0): persist the national id that the frontend already
 * collects (`patientFromApi`/`patientToApi` in mappers.js) but was silently
 * dropped on the server. Nullable so existing rows stay valid.
 */
export class AddPatientNationalId1796129646125 implements MigrationInterface {
  name = 'AddPatientNationalId1796129646125';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" ADD "national_id" varchar(20) NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "national_id"`);
  }
}
