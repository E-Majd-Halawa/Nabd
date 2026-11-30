import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDoctorNotes1795119000000 implements MigrationInterface {
  name = 'AddDoctorNotes1795119000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "doctor_notes" (
        "id" serial PRIMARY KEY,
        "doctor_id" int NOT NULL,
        "patient_id" int,
        "text" text NOT NULL,
        "created_at" timestamp NOT NULL DEFAULT now()
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "doctor_notes"`);
  }
}
