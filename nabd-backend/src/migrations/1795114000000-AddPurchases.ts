import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchases1795114000000 implements MigrationInterface {
  name = 'AddPurchases1795114000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "purchases" (
        "id" serial PRIMARY KEY,
        "supplier_id" int NOT NULL,
        "date" date NOT NULL,
        "invoice_no" varchar,
        "note" text,
        "lines" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "total" numeric(12,2) NOT NULL DEFAULT 0,
        "status" varchar NOT NULL DEFAULT 'draft',
        "received_at" timestamp,
        "received_by" int,
        "version" int NOT NULL DEFAULT 1,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "purchases"`);
  }
}
