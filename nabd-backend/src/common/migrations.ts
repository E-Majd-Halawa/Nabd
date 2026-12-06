/**
 * Migration safety gate.
 *
 * TypeORM is configured with `migrationsRun: false`, so a database that is
 * behind the code (a migration file exists but was never executed) boots fine
 * and only fails later with opaque 500s such as `column Clinic.active does not
 * exist`. We therefore refuse to start when migrations are pending.
 *
 * Escape hatches are deliberate and narrow:
 *  - NODE_ENV=test: the integration runner applies migrations before spawning
 *    the app, and unit tests must not touch a database.
 *  - MIGRATIONS_STRICT=false: explicit opt-out for controlled local setups.
 *  - DB_SYNC=true: schema is managed by TypeORM synchronize, not migrations.
 */
export function shouldEnforceMigrations(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === 'test') return false;
  if (env.MIGRATIONS_STRICT === 'false') return false;
  if (env.DB_SYNC === 'true') return false;
  return true;
}

export const PENDING_MIGRATIONS_MESSAGE =
  'Pending TypeORM migrations detected. Run `npm run migration:run` (after `npm run build`) before starting the server. ' +
  'Startup aborted to avoid runtime 500 errors. ' +
  'يوجد ترحيلات قاعدة بيانات غير مطبّقة. شغّل الأمر npm run migration:run قبل تشغيل الخادم.';
