# Runbook

## Start/Stop
- Backend: `npm run start:dev` in nabd-backend/
- Frontend: `npm run dev` in nabd-react/

## Deploy
- See docs/deploy.md

## Backup/Restore
- Run ops/backup/pg-backup.sh
- Restore: ops/backup/restore-verify.sh

## Incidents
- slot_taken/stale spikes: check concurrent booking
- DB nearly full: check storage
- Redis down: app falls back to in-memory
- Stuck jobs: check scheduler
- Integrity findings: run POST /admin/jobs/integrity
- JWT secret rotation: set JWT_SECRET_PREVIOUS
- Locked-out users: check user.lockedUntil
- Suspected data exposure: check audit logs