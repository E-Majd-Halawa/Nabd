import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIntegrityReports1795112000000 implements MigrationInterface {
  name = 'AddIntegrityReports1795112000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "integrity_reports" (
        "id" serial PRIMARY KEY,
        "run_at" timestamp NOT NULL DEFAULT now(),
        "ok" boolean NOT NULL,
        "findings" jsonb NOT NULL DEFAULT '[]'::jsonb
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "integrity_reports"`);
  }
}
