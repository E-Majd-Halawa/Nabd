import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIdempotency1795103000000 implements MigrationInterface {
  name = 'AddIdempotency1795103000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "idempotency_keys" (
        "id" serial PRIMARY KEY,
        "key" varchar(80) NOT NULL,
        "endpoint" varchar(120) NOT NULL,
        "user_id" int NOT NULL,
        "request_hash" char(64) NOT NULL,
        "response_status" int,
        "response_body" jsonb,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "expires_at" timestamptz NOT NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_idempotency_key_endpoint_user" ON "idempotency_keys" ("key", "endpoint", "user_id")`);

    // Natural key of a batch; makes receive an atomic upsert (AGENTS invariant 2).
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_med_batch_lot" ON "med_batches" ("medicine_id", "lot", "expiry")`);

    // CHECK constraints
    await queryRunner.query(`ALTER TABLE "med_batches" ADD CONSTRAINT "chk_med_batches_qty" CHECK (qty >= 0)`);
    await queryRunner.query(`ALTER TABLE "medicines" ADD CONSTRAINT "chk_medicines_stock" CHECK (stock >= 0)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "medicines" DROP CONSTRAINT IF EXISTS "chk_medicines_stock"`);
    await queryRunner.query(`ALTER TABLE "med_batches" DROP CONSTRAINT IF EXISTS "chk_med_batches_qty"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_med_batch_lot"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "idempotency_keys"`);
  }
}
