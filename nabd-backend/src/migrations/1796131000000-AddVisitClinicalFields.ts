import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Step 1a: persist the clinical fields the doctor saves in visit.js
 * (complaint, history, vitals, notes, follow-up). Diagnosis already existed.
 * Timers/segStart and follow-up skip/booked metadata remain frontend-only (out of scope).
 */
export class AddVisitClinicalFields1796131000000 implements MigrationInterface {
  name = 'AddVisitClinicalFields1796131000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "visits" ADD "complaint" text`);
    await queryRunner.query(`ALTER TABLE "visits" ADD "history" text`);
    await queryRunner.query(`ALTER TABLE "visits" ADD "vitals" jsonb NOT NULL DEFAULT '{}'::jsonb`);
    await queryRunner.query(`ALTER TABLE "visits" ADD "notes" text`);
    await queryRunner.query(`ALTER TABLE "visits" ADD "follow_up" date`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "follow_up"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "notes"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "vitals"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "history"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN "complaint"`);
  }
}
