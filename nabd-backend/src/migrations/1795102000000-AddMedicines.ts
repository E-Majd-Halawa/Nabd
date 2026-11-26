import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMedicines1795102000000 implements MigrationInterface {
  name = 'AddMedicines1795102000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "medicines" (
        "id" serial PRIMARY KEY,
        "name" varchar NOT NULL,
        "strength" varchar,
        "form" varchar,
        "price" numeric(12,2) NOT NULL DEFAULT 0,
        "min_stock" int NOT NULL DEFAULT 0,
        "allergy_keys" text NOT NULL DEFAULT '',
        "active" boolean NOT NULL DEFAULT true,
        "stock" int NOT NULL DEFAULT 0,
        "identity_key" varchar NOT NULL,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_medicine_identity" ON "medicines" ("identity_key") WHERE active = true`);

    await queryRunner.query(`
      CREATE TABLE "med_batches" (
        "id" serial PRIMARY KEY,
        "medicine_id" int NOT NULL,
        "lot" varchar(60) NOT NULL,
        "expiry" date NOT NULL,
        "qty" int NOT NULL DEFAULT 0,
        "note" text,
        "created_at" timestamp NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "stock_movements" (
        "id" serial PRIMARY KEY,
        "medicine_id" int NOT NULL,
        "batch_id" int,
        "kind" varchar(32) NOT NULL,
        "qty" int NOT NULL,
        "ref_id" int,
        "user_id" int,
        "created_at" timestamp NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "stock_movements"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "med_batches"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_medicine_identity"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "medicines"`);
  }
}
