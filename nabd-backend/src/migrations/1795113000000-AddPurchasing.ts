import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchasing1795113000000 implements MigrationInterface {
  name = 'AddPurchasing1795113000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "suppliers" (
        "id" serial PRIMARY KEY,
        "name" varchar NOT NULL,
        "identity_key" varchar NOT NULL UNIQUE,
        "active" boolean NOT NULL DEFAULT true,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "supplies" (
        "id" serial PRIMARY KEY,
        "name" varchar NOT NULL,
        "identity_key" varchar NOT NULL UNIQUE,
        "min_stock" int NOT NULL DEFAULT 0,
        "cost" numeric(12,2) NOT NULL DEFAULT 0,
        "stock" int NOT NULL DEFAULT 0,
        "active" boolean NOT NULL DEFAULT true,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "supply_movements" (
        "id" serial PRIMARY KEY,
        "supply_id" int NOT NULL,
        "kind" varchar NOT NULL,
        "qty" int NOT NULL,
        "ref_id" int,
        "created_at" timestamp NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "supply_movements"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "supplies"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "suppliers"`);
  }
}
