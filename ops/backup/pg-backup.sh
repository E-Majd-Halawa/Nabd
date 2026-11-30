#!/bin/bash
# PostgreSQL backup script
# Usage: ./pg-backup.sh
set -euo pipefail

DB_URL="${DATABASE_URL:-postgres://nabd:nabd@localhost:5432/nabd}"
BACKUP_DIR="${BACKUP_DIR:-/tmp/backups}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"

pg_dump "$DB_URL" -Fc -f "$BACKUP_DIR/backup_$TIMESTAMP.dump"
echo "Backup completed: $BACKUP_DIR/backup_$TIMESTAMP.dump"