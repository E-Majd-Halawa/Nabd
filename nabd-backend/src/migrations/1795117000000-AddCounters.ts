import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCounters1795117000000 implements MigrationInterface {
  name = 'AddCounters1795117000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "counters" (
        "key" text PRIMARY KEY,
        "value" int NOT NULL DEFAULT 0
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "counters"`);
  }
}
