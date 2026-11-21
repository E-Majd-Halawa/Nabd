import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBrandSettings1795092000000 implements MigrationInterface {
  name = 'AddBrandSettings1795092000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "brand_settings" (
        "id" integer NOT NULL DEFAULT 1,
        "name" character varying(120) NOT NULL DEFAULT '',
        "logo" text NOT NULL DEFAULT '',
        "open" integer NOT NULL DEFAULT 8,
        "close" integer NOT NULL DEFAULT 17,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_brand_settings" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`INSERT INTO "brand_settings" ("id","name","logo","open","close") VALUES (1,'Nabd','',8,17)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "brand_settings"`);
  }
}
