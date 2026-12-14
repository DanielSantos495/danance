#!/usr/bin/env bash
# Local end-to-end test of backup.sh + restore-drill.sh, with no cloud involved:
#   docker compose --profile ops run --rm backup /ops/test-local.sh
# Uses a throwaway age key, a local folder as the "bucket" and the danance_restore database.

set -euo pipefail

# shellcheck source=common.sh
. "$(dirname "$0")/common.sh"

require_env DATABASE_URL RESTORE_DATABASE_URL

work="$(mktemp -d)"
scratch_table="backup_drill_scratch"
cleanup() {
  psql "${DATABASE_URL}" -X -q -c "DROP TABLE IF EXISTS ${scratch_table};" || true
  rm -rf "${work}"
}
trap cleanup EXIT

# Throwaway key pair: the private key stays in this temporary folder and dies with it.
age-keygen -o "${work}/key.txt" 2>/dev/null
recipient="$(age-keygen -y "${work}/key.txt")"

# A known row, so the drill proves data (not only empty tables) survives the round trip.
psql "${DATABASE_URL}" -X -q -v ON_ERROR_STOP=1 \
  -c "CREATE TABLE IF NOT EXISTS ${scratch_table} (id int PRIMARY KEY, note text);" \
  -c "INSERT INTO ${scratch_table} VALUES (1, 'restore drill') ON CONFLICT DO NOTHING;"

export BACKUP_REMOTE=/backups
BACKUP_AGE_RECIPIENT="${recipient}" "$(dirname "$0")/backup.sh"

# The newest manifest names the backup just written (timestamps sort as text).
latest="$(cd "${BACKUP_REMOTE}" && find danance -name '*.manifest.json.age' | sort | tail -n 1)"
object="${latest%.manifest.json.age}"

# The script's exit code becomes this test's exit code (set -e stops on a failed drill).
AGE_IDENTITY_FILE="${work}/key.txt" "$(dirname "$0")/restore-drill.sh" "${object}"
