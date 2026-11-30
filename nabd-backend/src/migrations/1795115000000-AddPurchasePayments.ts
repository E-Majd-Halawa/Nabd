import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchasePayments1795115000000 implements MigrationInterface {
  name = 'AddPurchasePayments1795115000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "purchase_payments" (
        "id" serial PRIMARY KEY,
        "purchase_id" int NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "method" varchar NOT NULL DEFAULT 'cash',
        "user_id" int,
        "receipt_no" int,
        "created_at" timestamp NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "purchase_payments"`);
  }
}
