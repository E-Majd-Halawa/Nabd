import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTemplates1795118000000 implements MigrationInterface {
  name = 'AddTemplates1795118000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "templates" (
        "id" serial PRIMARY KEY,
        "kind" varchar NOT NULL,
        "owner_doctor_id" int,
        "shared" boolean NOT NULL DEFAULT false,
        "name" varchar(80) NOT NULL,
        "data" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "templates"`);
  }
}
