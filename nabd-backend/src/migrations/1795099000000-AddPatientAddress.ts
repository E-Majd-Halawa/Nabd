import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPatientAddress1795099000000 implements MigrationInterface {
  name = 'AddPatientAddress1795099000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" ADD "address" varchar`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "address"`);
  }
}
