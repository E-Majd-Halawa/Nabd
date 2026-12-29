# Runbook

## Start/Stop

Production (Docker Compose, from the repo root — see docs/deploy.md):

- Start/update: `docker compose up -d --build`
- Status: `docker compose ps`
- Logs: `docker compose logs -f backend frontend`
- Stop (data kept in volumes): `docker compose down`
- Never `docker compose down -v` on real data: it deletes the database
  and uploaded-files volumes.
- Health: `GET /api/ready` (backend + DB) and `GET /api/health`.

Local development:

- Backend: `npm run start:dev` in nabd-backend/ (needs PostgreSQL; see
  nabd-backend/README.md and nabd-backend/.env.example)
- Frontend: `npm run dev` in frontend/ (Vite on :5173, proxies /api to
  the backend on :3000). The public site is `frontend/src/site/`, the
  clinic panel entry is `frontend/clinic/`, and the ClinicWeb panel
  pages live in `frontend/public/ClinicWeb/`.

## Settings source (public site & booking)
- Public site hours/logo and booking slots use Home admin `clinic_settings`
  (`open_hr`, `close_hr`, `logo`) exposed by `GET /api/public/settings`
  (`open`, `close`, `logo`) and `GET /api/public/doctors`; defaults are 8–17
  when no `clinic_settings` row exists.
- Brand settings (`PUT /api/settings/brand`, `brand_settings`) remain internal
  for clinic name/billing/print and no longer control public hours, slots or logo.

## Deploy
- See docs/deploy.md (Compose stack, secrets, TLS, update, backups).

## Backup/Restore
- Backup: `DATABASE_URL=... ops/backup/pg-backup.sh`
  (custom-format dump into $BACKUP_DIR, default /tmp/backups)
- Verify latest backup (real archive check via `pg_restore --list`;
  fails clearly if the file or PostgreSQL tools are missing):
  `ops/backup/restore-verify.sh [path-to-backup]`
- Full restore drill into a scratch DB (never production; the script
  refuses target names without verify/scratch/restore_test):
  `RESTORE_VERIFY_DB_URL=... RESTORE_VERIFY_CONFIRM=restore-into-scratch-db ops/backup/restore-verify.sh <backup>`
- Production restore is a deliberate manual procedure: see docs/deploy.md.

## Incidents
- slot_taken/stale spikes: check concurrent booking
- DB nearly full: check storage
- Redis down: app falls back to in-memory
- Stuck jobs: check scheduler
- Integrity findings: run POST /admin/jobs/integrity
- JWT secret rotation: set JWT_SECRET_PREVIOUS
- Locked-out users: check user.lockedUntil
- Suspected data exposure: check audit logs
- Backend will not boot after deploy: check `docker compose logs migrate
  backend` — pending migrations block startup by design; fix the
  migration, do not disable MIGRATIONS_STRICT in production.
- Frontend loads but API calls fail: check `docker compose ps` (backend
  healthy?) and `curl /api/ready` through the frontend port; /api and
  /socket.io are proxied by frontend/nginx.conf.
