import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Admin-managed hero image for the public home section.
 * Additive only; the empty default keeps the hero single-column until Majd uploads one.
 */
export class AddHeroImage1799000000001 implements MigrationInterface {
  name = 'AddHeroImage1799000000001';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "clinic_settings" ADD COLUMN IF NOT EXISTS "hero_image" text NOT NULL DEFAULT ''`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "clinic_settings" DROP COLUMN IF EXISTS "hero_image"`);
  }
}
