import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLabAmendments1795110000000 implements MigrationInterface {
  name = 'AddLabAmendments1795110000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lab_requests" ADD COLUMN "amended_at" timestamp NULL`);
    await queryRunner.query(`ALTER TABLE "lab_requests" ADD COLUMN "amended_by" int NULL`);
    await queryRunner.query(`ALTER TABLE "lab_requests" ADD COLUMN "amend_count" int NOT NULL DEFAULT 0`);
    await queryRunner.query(`
      CREATE TABLE "audit_log" (
        "id" serial PRIMARY KEY,
        "action" varchar NOT NULL,
        "meta" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "created_at" timestamp NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_log"`);
    await queryRunner.query(`ALTER TABLE "lab_requests" DROP COLUMN "amend_count"`);
    await queryRunner.query(`ALTER TABLE "lab_requests" DROP COLUMN "amended_by"`);
    await queryRunner.query(`ALTER TABLE "lab_requests" DROP COLUMN "amended_at"`);
  }
}
