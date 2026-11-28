import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Step 21 (P4.3) — prescriptions.
 * - patients.allergies: free-text allergy list (frontend: patients.js form field `pAllergies`).
 * - visits.diagnosis: clinical diagnosis (frontend: visit.js `ex_diagnosis`), needed by the
 *   pharmacy queue (step 22) and the print data (step 25).
 * - prescriptions: the prescription header; the items are stored as a JSONB snapshot of the
 *   medicines at order time (frontend: visit.js `sendRx` -> DB.insert('rx', {items})).
 */
export class AddPrescriptions1795104000000 implements MigrationInterface {
  name = 'AddPrescriptions1795104000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" ADD COLUMN "allergies" text NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE "visits" ADD COLUMN "diagnosis" text`);

    await queryRunner.query(`
      CREATE TABLE "prescriptions" (
        "id" serial PRIMARY KEY,
        "visit_id" int NOT NULL,
        "patient_id" int NOT NULL,
        "doctor_id" int NOT NULL,
        "date" date NOT NULL,
        "status" varchar NOT NULL,
        "items" jsonb NOT NULL,
        "dispensed_by" int,
        "dispensed_at" timestamptz,
        "version" int NOT NULL DEFAULT 1,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "idx_prescriptions_status_id" ON "prescriptions" ("status", "id")`);
    await queryRunner.query(`CREATE INDEX "idx_prescriptions_visit" ON "prescriptions" ("visit_id")`);
    await queryRunner.query(`CREATE INDEX "idx_prescriptions_created_id" ON "prescriptions" ("created_at", "id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "prescriptions"`);
    await queryRunner.query(`ALTER TABLE "visits" DROP COLUMN IF EXISTS "diagnosis"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN IF EXISTS "allergies"`);
  }
}
