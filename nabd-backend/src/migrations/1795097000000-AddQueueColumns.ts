import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddQueueColumns1795097000000 implements MigrationInterface {
  name = 'AddQueueColumns1795097000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "appointments" ADD "arrived_at" timestamptz`);
    await queryRunner.query(`ALTER TABLE "appointments" ADD "ticket_no" integer`);
    await queryRunner.query(`ALTER TABLE "visits" ADD "status" varchar`);
    await queryRunner.query(`ALTER TABLE "visits" ADD "started_at" timestamptz`);
    await queryRunner.query(`ALTER TABLE "visits" ADD "finished_at" timestamptz`);
    // Pre-queue visits had no status; treat them as completed so they do not
    // surface as running visits in the live queue.
    await queryRunner.query(`UPDATE "visits" SET "status" = 'مكتمل' WHERE "status" IS NULL`);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_ticket_date" ON "appointments" ("date", "ticket_no") WHERE "ticket_no" IS NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."uq_ticket_date"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "finished_at"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "started_at"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "status"`);
    await queryRunner.query(`ALTER TABLE "appointments" DROP COLUMN "ticket_no"`);
    await queryRunner.query(`ALTER TABLE "appointments" DROP COLUMN "arrived_at"`);
  }
}
