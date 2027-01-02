import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Public-site English name for specialties (departments).
 * Additive only; the empty default keeps existing rows and the seed valid.
 */
export class AddSpecialtyNameEn1799000000002 implements MigrationInterface {
  name = 'AddSpecialtyNameEn1799000000002';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "specialties" ADD COLUMN IF NOT EXISTS "name_en" varchar(200) NOT NULL DEFAULT ''`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "specialties" DROP COLUMN IF EXISTS "name_en"`);
  }
}
