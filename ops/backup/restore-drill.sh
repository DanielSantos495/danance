#!/usr/bin/env bash
# Restore drill: proves a backup can actually be restored, not just that it was uploaded.
# Usage: restore-drill.sh danance/YYYY/MM/danance-<timestamp>   (no file extension)
# Inputs: AGE_IDENTITY_FILE, RESTORE_DATABASE_URL, and BACKUP_REMOTE or the R2_* variables.
# Prints "restore drill OK: <n> tables match" and exits 0, or prints the differences and exits 1.

set -euo pipefail

# shellcheck source=common.sh
. "$(dirname "$0")/common.sh"

if [ "$#" -ne 1 ]; then
  log "usage: restore-drill.sh <object-path-without-extension>"
  exit 1
fi
object="$1"

require_env AGE_IDENTITY_FILE RESTORE_DATABASE_URL
configure_remote

# Safety catch: pg_restore --clean DROPS every object it is about to restore. Refuse any
# target whose database name lacks "restore", so a mixed-up variable can never wipe
# production or the dev database.
target_db="$(psql "${RESTORE_DATABASE_URL}" -X -A -t -c 'SELECT current_database();')"
if [[ "${target_db}" != *restore* ]]; then
  log "refusing to restore into database '${target_db}': its name must contain 'restore'"
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT

log "downloading ${object}"
rclone copyto --quiet "${BACKUP_REMOTE}/${object}.dump.age" "${work}/backup.dump.age"
rclone copyto --quiet "${BACKUP_REMOTE}/${object}.manifest.json.age" "${work}/manifest.json.age"

# age -d with the PRIVATE key (identity): only the owner, who holds it, can read backups.
age -d -i "${AGE_IDENTITY_FILE}" -o "${work}/backup.dump" "${work}/backup.dump.age"
age -d -i "${AGE_IDENTITY_FILE}" -o "${work}/manifest.json" "${work}/manifest.json.age"

log "restoring into ${target_db}"
# Start from an empty database: --clean only drops objects that are IN the backup, so a
# table left by an older drill would survive and show up as a false difference. A DO block
# is an anonymous PL/pgSQL function, here looping over every user schema to drop it.
psql "${RESTORE_DATABASE_URL}" -X -q -v ON_ERROR_STOP=1 <<'SQL'
DO $$
DECLARE s text;
BEGIN
  FOR s IN SELECT nspname FROM pg_namespace
    WHERE nspname NOT LIKE 'pg\_%' AND nspname <> 'information_schema'
  LOOP
    EXECUTE format('DROP SCHEMA %I CASCADE', s);
  END LOOP;
END $$;
CREATE SCHEMA public;
SQL
# --clean --if-exists: drop each object before recreating it, without failing when it is
# missing, so the drill can be repeated on the same database.
# --exit-on-error: any SQL error fails the drill instead of being counted and ignored.
pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error \
  --dbname="${RESTORE_DATABASE_URL}" "${work}/backup.dump"

restored="$(psql "${RESTORE_DATABASE_URL}" -X -q -A -t -v ON_ERROR_STOP=1 \
  -c "$(tr '\n' ' ' <<<"${TABLE_COUNTS_SQL}")")"

# jq compares both {table: count} objects. It lists every table whose count differs or
# that exists on only one side; an empty list means the restore is exact.
differences="$(jq -n --argjson expected "$(jq '.tables' "${work}/manifest.json")" \
  --argjson actual "${restored}" '
  [($expected + $actual) | keys[]
    | select($expected[.] != $actual[.])
    | "\(.): expected \($expected[.] // "missing"), restored \($actual[.] // "missing")"]')"

if [ "$(jq 'length' <<<"${differences}")" -ne 0 ]; then
  log "restore drill FAILED:"
  jq -r '.[]' <<<"${differences}" >&2
  exit 1
fi

echo "restore drill OK: $(jq 'length' <<<"${restored}") tables match"
