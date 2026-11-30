import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMedicalDocuments1795120000000 implements MigrationInterface {
  name = 'AddMedicalDocuments1795120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "medical_documents" (
        "id" serial PRIMARY KEY,
        "kind" varchar NOT NULL,
        "visit_id" int NOT NULL,
        "patient_id" int NOT NULL,
        "doctor_id" int NOT NULL,
        "number" varchar NOT NULL,
        "data" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "issued_at" timestamp NOT NULL DEFAULT now(),
        "voided_at" timestamp,
        "void_reason" text
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "medical_documents"`);
  }
}
