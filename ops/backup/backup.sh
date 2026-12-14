#!/usr/bin/env bash
# Daily off-site backup: dump the database, encrypt it, upload it with a row-count manifest.
# Inputs: DATABASE_URL, BACKUP_AGE_RECIPIENT, and BACKUP_REMOTE or the R2_* variables.
# Exit code 0 only when both files are uploaded; anything else fails the cron run.

# Strict mode: -e stops on the first failing command, -u treats unset variables as errors,
# and pipefail makes `a | b` fail when `a` fails (by default only `b`'s status counts).
set -euo pipefail

# shellcheck source=common.sh
. "$(dirname "$0")/common.sh"

require_env DATABASE_URL BACKUP_AGE_RECIPIENT
configure_remote

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
created_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
name="danance-${timestamp}"
prefix="${BACKUP_REMOTE}/danance/$(date -u +%Y)/$(date -u +%m)"

# Temporary folder, removed on ANY exit (success, error or kill) by the trap below. A trap
# is like a `finally` block for the whole script. Unencrypted data never touches this disk.
work="$(mktemp -d)"
cleanup() {
  # Stopping psql closes its connection, and the server rolls back anything left open.
  if [ -n "${PSQL_PID:-}" ]; then
    kill "${PSQL_PID}" 2>/dev/null || true
  fi
  rm -rf "${work}"
}
trap cleanup EXIT

# Consistent snapshot: the dump and the row counts must describe the SAME moment, or a row
# inserted in between would make the restore drill report a false mismatch. A REPEATABLE
# READ transaction exports its snapshot; pg_dump then reads through that exact snapshot.
# coproc starts psql in the background with pipes to its stdin and stdout, so this script
# can keep the transaction open while running other commands.
coproc PSQL { psql "${DATABASE_URL}" -X -q -A -t -v ON_ERROR_STOP=1 2>&1; }
psql_in="${PSQL[1]}"
psql_out="${PSQL[0]}"

echo "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;" >&"${psql_in}"
echo "SELECT pg_export_snapshot();" >&"${psql_in}"
read -r -t 30 snapshot <&"${psql_out}" || { log "could not start the snapshot transaction"; exit 1; }
if [[ ! "${snapshot}" =~ ^[0-9A-F-]+$ ]]; then
  log "unexpected snapshot id from psql"
  exit 1
fi

# Written with a builtin, not through a pipe: bash does not pass coproc pipes to subshells.
printf '%s\n' "${TABLE_COUNTS_SQL}" >&"${psql_in}"
read -r -t 300 counts <&"${psql_out}" || { log "could not count the tables"; exit 1; }

log "dumping ${name}"
# Custom format (-Fc): compressed, and pg_restore can restore it selectively.
# --no-owner/--no-acl: skip role names, so it restores into any database user.
# age -r encrypts to a PUBLIC key: this server can lock backups but never unlock them.
pg_dump --format=custom --no-owner --no-acl --snapshot="${snapshot}" --dbname="${DATABASE_URL}" \
  | age -r "${BACKUP_AGE_RECIPIENT}" > "${work}/${name}.dump.age"

# The snapshot is no longer needed: end the transaction.
echo "COMMIT;" >&"${psql_in}"

jq -n --arg createdAt "${created_at}" --argjson tables "${counts}" \
  '{createdAt: $createdAt, tables: $tables}' \
  | age -r "${BACKUP_AGE_RECIPIENT}" > "${work}/${name}.manifest.json.age"

# Upload the dump first and the manifest last: a manifest in the bucket means its dump is
# complete, so a run killed halfway never leaves a backup that looks valid.
rclone copyto --quiet "${work}/${name}.dump.age" "${prefix}/${name}.dump.age"
rclone copyto --quiet "${work}/${name}.manifest.json.age" "${prefix}/${name}.manifest.json.age"

table_total="$(jq 'length' <<<"${counts}")"
log "uploaded danance/$(date -u +%Y)/$(date -u +%m)/${name} (${table_total} tables)"
