import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddHomeAdmin1796132000000 implements MigrationInterface {
  name = 'AddHomeAdmin1796132000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "reviews" (
        "id" serial NOT NULL,
        "name" character varying(100) NOT NULL,
        "rating" smallint NOT NULL,
        "comment" text NOT NULL,
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reviews" PRIMARY KEY ("id"),
        CONSTRAINT "uq_reviews_identity" UNIQUE ("name", "rating", "comment"),
        CONSTRAINT "chk_reviews_rating" CHECK ("rating" >= 1 AND "rating" <= 5),
        CONSTRAINT "chk_reviews_status" CHECK ("status" IN ('pending','confirmed','hidden'))
      )
    `);
    await queryRunner.query(`CREATE INDEX "idx_reviews_status_created" ON "reviews" ("status", "created_at")`);

    await queryRunner.query(`
      CREATE TABLE "clinic_settings" (
        "id" integer NOT NULL DEFAULT 1,
        "contact_phone" character varying(32),
        "contact_email" character varying(120),
        "whatsapp" character varying(32),
        "address_ar" text NOT NULL DEFAULT '',
        "address_en" text NOT NULL DEFAULT '',
        "map_lat" numeric(10,7),
        "map_lng" numeric(10,7),
        "hours_ar" character varying(64) NOT NULL DEFAULT '',
        "hours_en" character varying(64) NOT NULL DEFAULT '',
        "emergency_hours_ar" character varying(64),
        "emergency_hours_en" character varying(64),
        "open_hr" smallint NOT NULL DEFAULT 8,
        "close_hr" smallint NOT NULL DEFAULT 17,
        "logo" text NOT NULL DEFAULT '',
        "about_ar" text NOT NULL DEFAULT '',
        "about_en" text NOT NULL DEFAULT '',
        "ai_enabled" boolean NOT NULL DEFAULT false,
        "ai_base_url" character varying(255),
        "ai_model" character varying(120),
        "ai_api_key_enc" text,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_clinic_settings" PRIMARY KEY ("id"),
        CONSTRAINT "chk_clinic_hours" CHECK ("open_hr" >= 0 AND "close_hr" <= 24 AND "open_hr" < "close_hr"),
        CONSTRAINT "chk_clinic_whatsapp" CHECK ("whatsapp" IS NULL OR "whatsapp" = '' OR "whatsapp" ~ '^[0-9]+$'),
        CONSTRAINT "chk_clinic_map" CHECK (("map_lat" IS NULL) = ("map_lng" IS NULL)),
        CONSTRAINT "chk_clinic_map_range" CHECK (
          ("map_lat" IS NULL OR ("map_lat" >= -90 AND "map_lat" <= 90)) AND
          ("map_lng" IS NULL OR ("map_lng" >= -180 AND "map_lng" <= 180))
        )
      )
    `);
    await queryRunner.query(`INSERT INTO "clinic_settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING`);

    await queryRunner.query(`
      CREATE TABLE "certificates" (
        "id" serial NOT NULL,
        "title" character varying(120) NOT NULL,
        "issuer" character varying(120) NOT NULL DEFAULT '',
        "image" text,
        "is_demo" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_certificates" PRIMARY KEY ("id"),
        CONSTRAINT "chk_certificates_title" CHECK (length(btrim("title")) > 0)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "settings_audit_log" (
        "id" bigserial NOT NULL,
        "key" character varying(64) NOT NULL,
        "old_value" jsonb,
        "new_value" jsonb,
        "user_id" integer NOT NULL,
        "changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "action" character varying(10) NOT NULL DEFAULT 'UPDATE',
        CONSTRAINT "PK_settings_audit_log" PRIMARY KEY ("id"),
        CONSTRAINT "chk_settings_audit_action" CHECK ("action" IN ('CREATE','UPDATE','DELETE'))
      )
    `);
    await queryRunner.query(`CREATE INDEX "idx_settings_audit_changed" ON "settings_audit_log" ("changed_at")`);
    await queryRunner.query(`CREATE INDEX "idx_settings_audit_key" ON "settings_audit_log" ("key")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "settings_audit_log"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "certificates"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "clinic_settings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reviews"`);
  }
}
