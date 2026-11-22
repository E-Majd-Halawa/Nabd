import { MigrationInterface, QueryRunner } from 'typeorm';
import { norm } from '../common/text';

export class AddPatientDuplicateColumns1795094000000 implements MigrationInterface {
  name = 'AddPatientDuplicateColumns1795094000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."uq_patient_phone"`);
    await queryRunner.query(`ALTER TABLE "patients" ADD "birth" date`);
    await queryRunner.query(`ALTER TABLE "patients" ADD "mobile_norm" varchar(9)`);
    await queryRunner.query(`ALTER TABLE "patients" ADD "name_norm" text NOT NULL DEFAULT ''`);

    // mobileNorm backfill in SQL (ASCII digits).
    await queryRunner.query(`
      UPDATE "patients"
      SET "mobile_norm" = CASE
        WHEN length(regexp_replace(COALESCE("phone", ''), '\\D', '', 'g')) >= 7
        THEN right(regexp_replace(COALESCE("phone", ''), '\\D', '', 'g'), 9)
        ELSE NULL
      END
    `);

    // nameNorm backfill in TS, batched.
    const rows = (await queryRunner.query(`SELECT "id", "name" FROM "patients" ORDER BY "id"`)) as Array<{ id: number; name: string }>;
    const BATCH = 1000;
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH);
      for (const r of batch) {
        const nn = norm(r.name);
        await queryRunner.query(`UPDATE "patients" SET "name_norm" = $1 WHERE "id" = $2`, [nn, r.id]);
      }
    }

    await queryRunner.query(`CREATE INDEX "idx_patients_mobile_norm" ON "patients" ("mobile_norm")`);
    await queryRunner.query(`CREATE INDEX "idx_patients_name_norm_birth" ON "patients" ("name_norm", "birth")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_patients_name_norm_birth"`);
    await queryRunner.query(`DROP INDEX "public"."idx_patients_mobile_norm"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "name_norm"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "mobile_norm"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "birth"`);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_patient_phone" ON "patients" ("phone") WHERE phone IS NOT NULL`);
  }
}
