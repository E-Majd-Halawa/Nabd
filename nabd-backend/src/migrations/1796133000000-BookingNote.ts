import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingNote1796133000000 implements MigrationInterface {
  name = 'BookingNote1796133000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "appointments" ADD "booking_note" varchar`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "appointments" DROP COLUMN "booking_note"`);
  }
}
