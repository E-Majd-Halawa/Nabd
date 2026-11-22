import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAppSettings1795098000000 implements MigrationInterface {
  name = 'AddAppSettings1795098000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "app_settings" (
        "key" character varying(64) NOT NULL,
        "value" jsonb NOT NULL,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_app_settings" PRIMARY KEY ("key")
      )
    `);
    // Backfill billing from the legacy examination service when it exists.
    await queryRunner.query(`
      INSERT INTO "app_settings" ("key", "value")
      SELECT 'billing', jsonb_build_object('visitServiceId', "id")
      FROM "services"
      WHERE "name" = 'كشف'
      ORDER BY "id" ASC
      LIMIT 1
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "app_settings"`);
  }
}
