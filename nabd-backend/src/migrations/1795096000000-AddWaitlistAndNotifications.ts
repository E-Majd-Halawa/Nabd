import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWaitlistAndNotifications1795096000000 implements MigrationInterface {
  name = 'AddWaitlistAndNotifications1795096000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "waitlist" (
        "id" SERIAL NOT NULL,
        "patient_id" integer NOT NULL,
        "doctor_id" integer,
        "date_from" date NOT NULL,
        "date_to" date NOT NULL,
        "period" varchar,
        "note" text NOT NULL DEFAULT '',
        "status" varchar NOT NULL DEFAULT 'waiting',
        "notified_slot" jsonb,
        "created_by" integer NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_waitlist" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" SERIAL NOT NULL,
        "type" varchar NOT NULL,
        "target_role" varchar NOT NULL,
        "payload" jsonb NOT NULL,
        "is_read" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notifications" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "notifications"`);
    await queryRunner.query(`DROP TABLE "waitlist"`);
  }
}
