import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserDoctorId1795089119621 implements MigrationInterface {
  name = 'AddUserDoctorId1795089119621';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD "doctor_id" integer`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "doctor_id"`);
  }
}
