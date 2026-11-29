import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLabRequestResults1795109000000 implements MigrationInterface {
  name = 'AddLabRequestResults1795109000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lab_requests" ADD COLUMN "done_at" timestamp NULL`);
    await queryRunner.query(`ALTER TABLE "lab_requests" ADD COLUMN "done_by" int NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lab_requests" DROP COLUMN "done_by"`);
    await queryRunner.query(`ALTER TABLE "lab_requests" DROP COLUMN "done_at"`);
  }
}
