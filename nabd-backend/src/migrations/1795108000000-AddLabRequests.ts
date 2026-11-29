import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLabRequests1795108000000 implements MigrationInterface {
  name = 'AddLabRequests1795108000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "lab_requests" (
        "id" serial PRIMARY KEY,
        "visit_id" int NOT NULL,
        "patient_id" int NOT NULL,
        "doctor_id" int NOT NULL,
        "date" date NOT NULL,
        "priority" varchar NOT NULL DEFAULT 'عادي',
        "clinical" text,
        "status" varchar NOT NULL DEFAULT 'جديد',
        "items" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "version" int NOT NULL DEFAULT 1,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "idx_lab_requests_visit" ON "lab_requests" ("visit_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "lab_requests"`);
  }
}
