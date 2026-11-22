import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOnlineBookingColumns1795095000000 implements MigrationInterface {
  name = 'AddOnlineBookingColumns1795095000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" ADD "mobile" varchar`);
    await queryRunner.query(`ALTER TABLE "patients" ADD "gender" varchar`);
    await queryRunner.query(`ALTER TABLE "patients" ADD "reg_status" varchar NOT NULL DEFAULT 'incomplete'`);
    await queryRunner.query(`ALTER TABLE "appointments" ADD "source" varchar NOT NULL DEFAULT 'staff'`);
    await queryRunner.query(`ALTER TABLE "appointments" ADD "booking_ref" varchar`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "appointments" DROP COLUMN "booking_ref"`);
    await queryRunner.query(`ALTER TABLE "appointments" DROP COLUMN "source"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "reg_status"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "gender"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "mobile"`);
  }
}
