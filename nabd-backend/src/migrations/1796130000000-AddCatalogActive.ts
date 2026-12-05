import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Catalog visibility flags: the legacy ClinicWeb admin lets staff mark a clinic
 * or doctor as inactive (`active` checkbox in clinics.html/doctors.html). The
 * backend had no such column, so the public site could not mirror that state.
 * Existing rows default to active so nothing disappears on upgrade.
 */
export class AddCatalogActive1796130000000 implements MigrationInterface {
  name = 'AddCatalogActive1796130000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "clinics" ADD "active" boolean NOT NULL DEFAULT true`);
    await queryRunner.query(`ALTER TABLE "doctors" ADD "active" boolean NOT NULL DEFAULT true`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "doctors" DROP COLUMN "active"`);
    await queryRunner.query(`ALTER TABLE "clinics" DROP COLUMN "active"`);
  }
}
