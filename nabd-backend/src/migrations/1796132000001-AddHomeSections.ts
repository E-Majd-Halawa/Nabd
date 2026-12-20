import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddHomeSections1796132000001 implements MigrationInterface {
  name = 'AddHomeSections1796132000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinic_settings"
        ADD COLUMN "social_facebook" character varying(300),
        ADD COLUMN "social_instagram" character varying(300),
        ADD COLUMN "social_twitter" character varying(300),
        ADD COLUMN "social_tiktok" character varying(300),
        ADD COLUMN "social_youtube" character varying(300),
        ADD COLUMN "discover_title_ar" text NOT NULL DEFAULT '',
        ADD COLUMN "discover_title_en" text NOT NULL DEFAULT '',
        ADD COLUMN "discover_text_ar" text NOT NULL DEFAULT '',
        ADD COLUMN "discover_text_en" text NOT NULL DEFAULT '',
        ADD COLUMN "discover_photos" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN "tech_title_ar" text NOT NULL DEFAULT '',
        ADD COLUMN "tech_title_en" text NOT NULL DEFAULT '',
        ADD COLUMN "tech_text_ar" text NOT NULL DEFAULT '',
        ADD COLUMN "tech_text_en" text NOT NULL DEFAULT '',
        ADD COLUMN "tech_photos" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD CONSTRAINT "chk_clinic_discover_photos" CHECK (jsonb_typeof("discover_photos") = 'array'),
        ADD CONSTRAINT "chk_clinic_tech_photos" CHECK (jsonb_typeof("tech_photos") = 'array')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinic_settings"
        DROP CONSTRAINT IF EXISTS "chk_clinic_tech_photos",
        DROP CONSTRAINT IF EXISTS "chk_clinic_discover_photos",
        DROP COLUMN IF EXISTS "tech_photos",
        DROP COLUMN IF EXISTS "tech_text_en",
        DROP COLUMN IF EXISTS "tech_text_ar",
        DROP COLUMN IF EXISTS "tech_title_en",
        DROP COLUMN IF EXISTS "tech_title_ar",
        DROP COLUMN IF EXISTS "discover_photos",
        DROP COLUMN IF EXISTS "discover_text_en",
        DROP COLUMN IF EXISTS "discover_text_ar",
        DROP COLUMN IF EXISTS "discover_title_en",
        DROP COLUMN IF EXISTS "discover_title_ar",
        DROP COLUMN IF EXISTS "social_youtube",
        DROP COLUMN IF EXISTS "social_tiktok",
        DROP COLUMN IF EXISTS "social_twitter",
        DROP COLUMN IF EXISTS "social_instagram",
        DROP COLUMN IF EXISTS "social_facebook"
    `);
  }
}
