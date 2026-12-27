import { MigrationInterface, QueryRunner } from "typeorm";

export class AddClinicSettingColumns1798285726656 implements MigrationInterface {
    name = 'AddClinicSettingColumns1798285726656'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."idx_settings_audit_changed"`);
        await queryRunner.query(`DROP INDEX "public"."idx_settings_audit_key"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP CONSTRAINT "chk_clinic_map_range"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP CONSTRAINT "chk_clinic_discover_photos"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP CONSTRAINT "chk_clinic_tech_photos"`);
        await queryRunner.query(`ALTER TABLE "reviews" DROP CONSTRAINT "uq_reviews_identity"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "milestones_ar" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "milestones_en" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "before_after_ar" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "before_after_en" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "faq_ar" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "faq_en" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "blog_ar" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "blog_en" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "journey_ar" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD "journey_en" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "visits" ALTER COLUMN "vitals" SET DEFAULT '{}'::jsonb`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_reviews_identity" ON "reviews" ("name", "rating", "comment") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."uq_reviews_identity"`);
        await queryRunner.query(`ALTER TABLE "visits" ALTER COLUMN "vitals" SET DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "journey_en"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "journey_ar"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "blog_en"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "blog_ar"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "faq_en"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "faq_ar"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "before_after_en"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "before_after_ar"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "milestones_en"`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" DROP COLUMN "milestones_ar"`);
        await queryRunner.query(`ALTER TABLE "reviews" ADD CONSTRAINT "uq_reviews_identity" UNIQUE ("name", "rating", "comment")`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD CONSTRAINT "chk_clinic_tech_photos" CHECK ((jsonb_typeof(tech_photos) = 'array'::text))`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD CONSTRAINT "chk_clinic_discover_photos" CHECK ((jsonb_typeof(discover_photos) = 'array'::text))`);
        await queryRunner.query(`ALTER TABLE "clinic_settings" ADD CONSTRAINT "chk_clinic_map_range" CHECK ((((map_lat IS NULL) OR ((map_lat >= ('-90'::integer)::numeric) AND (map_lat <= (90)::numeric))) AND ((map_lng IS NULL) OR ((map_lng >= ('-180'::integer)::numeric) AND (map_lng <= (180)::numeric)))))`);
        await queryRunner.query(`CREATE INDEX "idx_settings_audit_key" ON "settings_audit_log" ("key") `);
        await queryRunner.query(`CREATE INDEX "idx_settings_audit_changed" ON "settings_audit_log" ("changed_at") `);
    }

}
