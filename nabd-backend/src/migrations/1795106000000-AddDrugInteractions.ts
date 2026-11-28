import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDrugInteractions1795106000000 implements MigrationInterface {
  name = 'AddDrugInteractions1795106000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "drug_interactions" (
        "id" serial PRIMARY KEY,
        "key_a" varchar NOT NULL,
        "key_b" varchar NOT NULL,
        "severity" varchar NOT NULL,
        "note" text,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_drug_interaction_pair" ON "drug_interactions" ("key_a", "key_b")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "drug_interactions"`);
  }
}
