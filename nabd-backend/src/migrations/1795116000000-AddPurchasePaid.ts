import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchasePaid1795116000000 implements MigrationInterface {
  name = 'AddPurchasePaid1795116000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "purchases" ADD COLUMN "paid" numeric(12,2) NOT NULL DEFAULT 0`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "purchases" DROP COLUMN "paid"`);
  }
}
