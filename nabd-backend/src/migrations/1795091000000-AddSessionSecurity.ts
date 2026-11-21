import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSessionSecurity1795091000000 implements MigrationInterface {
  name = 'AddSessionSecurity1795091000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The sessions table itself was already present in Init. This migration
    // adds the tokenVersion snapshot used by refresh, the lookup indexes
    // used by refresh/logout/cleanup, and a database trigger that revokes
    // sessions whenever a user's password, role or active status changes
    // (and bumps tokenVersion so access tokens die).
    await queryRunner.query(`ALTER TABLE "sessions" ADD "token_version" integer NOT NULL DEFAULT '0'`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_sessions_user_id" ON "sessions" ("user_id") `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_sessions_family_id" ON "sessions" ("family_id") `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_sessions_expires_at" ON "sessions" ("expires_at") `);
    await queryRunner.query(`
            CREATE OR REPLACE FUNCTION "revoke_sessions_on_user_security_change"()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF (NEW.password_hash IS DISTINCT FROM OLD.password_hash)
                   OR (NEW.role IS DISTINCT FROM OLD.role)
                   OR (NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
                    NEW.token_version := OLD.token_version + 1;
                    UPDATE "sessions"
                       SET "revoked_at" = now()
                     WHERE "user_id" = NEW.id
                       AND "revoked_at" IS NULL;
                END IF;
                RETURN NEW;
            END;
            $$;
        `);
    await queryRunner.query(
      `CREATE TRIGGER "trg_users_security_change" BEFORE UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION "revoke_sessions_on_user_security_change"()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER "trg_users_security_change" ON "users"`);
    await queryRunner.query(`DROP FUNCTION "revoke_sessions_on_user_security_change"()`);
    await queryRunner.query(`DROP INDEX "public"."idx_sessions_expires_at"`);
    await queryRunner.query(`DROP INDEX "public"."idx_sessions_family_id"`);
    await queryRunner.query(`DROP INDEX "public"."idx_sessions_user_id"`);
    await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN "token_version"`);
  }
}
