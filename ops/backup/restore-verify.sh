#!/bin/bash
# Verify that a PostgreSQL backup is actually restorable.
#
# Usage:
#   ops/backup/restore-verify.sh [path-to-backup]
#
# With no argument it uses $BACKUP_FILE, or the newest backup_*.dump in
# $BACKUP_DIR (default /tmp/backups, matching pg-backup.sh).
#
# What it checks (and only what it checks — no false PASS):
#   1. The backup file exists and is non-empty.
#   2. Custom-format dumps (.dump/.backup): `pg_restore --list` must read
#      the archive TOC and find table entries. This proves the archive is
#      readable and structurally sound; it does NOT restore.
#      Plain SQL (.sql/.sql.gz): gzip integrity (if gzipped) plus a
#      pg_dump header / CREATE TABLE marker.
#   3. Optional full restore drill: if RESTORE_VERIFY_DB_URL is set, the
#      backup is really restored into that database and the resulting
#      table count is checked. Safety rails: the target database name
#      must contain verify/scratch/restore_test, and
#      RESTORE_VERIFY_CONFIRM=restore-into-scratch-db must be set, so this
#      can never be pointed at production by accident.
#
# Exit codes: 0 = verified, 1 = backup failed verification,
#             2 = usage / missing file, 3 = required tool missing.
set -uo pipefail

fail() { echo "FAIL: $1" >&2; exit "${2:-1}"; }

BACKUP_DIR="${BACKUP_DIR:-/tmp/backups}"
BACKUP_FILE="${1:-${BACKUP_FILE:-}}"

if [ -z "$BACKUP_FILE" ]; then
  # Newest pg-backup.sh output in BACKUP_DIR.
  BACKUP_FILE="$(ls -t "$BACKUP_DIR"/backup_*.dump 2>/dev/null | head -n 1 || true)"
  [ -n "$BACKUP_FILE" ] || fail "no backup argument given and no backup_*.dump found in BACKUP_DIR=$BACKUP_DIR" 2
fi

[ -f "$BACKUP_FILE" ] || fail "backup file not found: $BACKUP_FILE" 2
[ -s "$BACKUP_FILE" ] || fail "backup file is empty: $BACKUP_FILE" 1

SIZE="$(stat -c %s "$BACKUP_FILE" 2>/dev/null || stat -f %z "$BACKUP_FILE" 2>/dev/null || echo unknown)"
echo "Verifying backup: $BACKUP_FILE ($SIZE bytes)"

TMP_LIST=""
TMP_ERR=""
cleanup() { [ -n "$TMP_LIST" ] && rm -f "$TMP_LIST"; [ -n "$TMP_ERR" ] && rm -f "$TMP_ERR"; }
trap cleanup EXIT

case "$BACKUP_FILE" in
  *.sql.gz)
    command -v gzip >/dev/null 2>&1 || fail "gzip is required to verify $BACKUP_FILE but is not installed" 3
    gzip -t "$BACKUP_FILE" || fail "gzip integrity check failed: $BACKUP_FILE"
    if ! gzip -dc "$BACKUP_FILE" | head -n 200 | grep -Eq 'PostgreSQL database dump|CREATE TABLE'; then
      fail "no pg_dump header or CREATE TABLE found in first 200 lines of $BACKUP_FILE"
    fi
    echo "OK: gzip integrity + SQL dump markers present (archive-level check only)"
    ;;
  *.sql)
    if ! head -n 200 "$BACKUP_FILE" | grep -Eq 'PostgreSQL database dump|CREATE TABLE'; then
      fail "no pg_dump header or CREATE TABLE found in first 200 lines of $BACKUP_FILE"
    fi
    echo "OK: SQL dump markers present (archive-level check only)"
    ;;
  *)
    # Custom-format archive from pg_dump -Fc (pg-backup.sh default).
    command -v pg_restore >/dev/null 2>&1 || \
      fail "pg_restore is required to verify $BACKUP_FILE but is not installed (install postgresql-client)" 3
    TMP_LIST="$(mktemp)"
    TMP_ERR="$(mktemp)"
    if ! pg_restore --list "$BACKUP_FILE" >"$TMP_LIST" 2>"$TMP_ERR"; then
      cat "$TMP_ERR" >&2
      fail "pg_restore --list could not read the archive: $BACKUP_FILE"
    fi
    ENTRIES="$(grep -cE '^[0-9]+;' "$TMP_LIST" || true)"
    TABLES="$(grep -cE ' TABLE ' "$TMP_LIST" || true)"
    [ "$ENTRIES" -gt 0 ] || fail "archive TOC is empty: $BACKUP_FILE"
    [ "$TABLES" -gt 0 ] || fail "archive contains no tables: $BACKUP_FILE"
    echo "OK: pg_restore --list read $ENTRIES TOC entries, $TABLES table entries (archive-level check only)"
    ;;
esac

# --- Optional: real restore drill into a scratch database ---
if [ -n "${RESTORE_VERIFY_DB_URL:-}" ]; then
  [ "${RESTORE_VERIFY_CONFIRM:-}" = "restore-into-scratch-db" ] || \
    fail "RESTORE_VERIFY_DB_URL is set but RESTORE_VERIFY_CONFIRM=restore-into-scratch-db is not; refusing to restore" 2
  DB_NAME="$(printf '%s' "$RESTORE_VERIFY_DB_URL" | sed -E 's#.*/([^/?]+)(\?.*)?$#\1#')"
  case "$DB_NAME" in
    *verify*|*scratch*|*restore_test*) ;;
    *) fail "refusing to restore into database '$DB_NAME': name must contain verify, scratch, or restore_test" 2 ;;
  esac
  command -v pg_restore >/dev/null 2>&1 || fail "pg_restore is required for the restore drill but is not installed" 3
  command -v psql >/dev/null 2>&1 || fail "psql is required for the restore drill but is not installed" 3
  echo "Restore drill: restoring into scratch database '$DB_NAME' ..."
  case "$BACKUP_FILE" in
    *.sql.gz) gzip -dc "$BACKUP_FILE" | psql "$RESTORE_VERIFY_DB_URL" -v ON_ERROR_STOP=1 -q || fail "restore drill failed (psql)" ;;
    *.sql)    psql "$RESTORE_VERIFY_DB_URL" -v ON_ERROR_STOP=1 -q -f "$BACKUP_FILE" || fail "restore drill failed (psql)" ;;
    *)        pg_restore --clean --if-exists --no-owner --dbname="$RESTORE_VERIFY_DB_URL" "$BACKUP_FILE" || fail "restore drill failed (pg_restore)" ;;
  esac
  TABLE_COUNT="$(psql "$RESTORE_VERIFY_DB_URL" -tA -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")" \
    || fail "could not query restored database"
  [ "${TABLE_COUNT:-0}" -gt 0 ] || fail "restore drill produced no public tables"
  echo "OK: restore drill completed, $TABLE_COUNT public tables present in '$DB_NAME'"
  echo "PASS: $BACKUP_FILE verified by full restore into scratch database '$DB_NAME'"
else
  echo "PASS: $BACKUP_FILE passed archive-level verification (full restore NOT performed;"
  echo "      set RESTORE_VERIFY_DB_URL to a scratch DB + RESTORE_VERIFY_CONFIRM=restore-into-scratch-db for a real restore drill)"
fi
