import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLabTests1795107000000 implements MigrationInterface {
  name = 'AddLabTests1795107000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "lab_tests" (
        "id" serial PRIMARY KEY,
        "name" varchar NOT NULL,
        "category" varchar NOT NULL,
        "kind" varchar NOT NULL,
        "unit" varchar,
        "low" varchar,
        "high" varchar,
        "price" numeric(12,2) NOT NULL DEFAULT 0,
        "active" boolean NOT NULL DEFAULT true,
        "identity_key" text NOT NULL,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_lab_test_identity" ON "lab_tests" ("identity_key")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "lab_tests"`);
  }
}
