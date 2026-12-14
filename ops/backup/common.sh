# Shared by backup.sh and restore-drill.sh. Sourced (`. common.sh`), not run: like an ES
# module import, its functions become available in the calling script's shell.

# Prints a message to stderr with a fixed prefix. Never pass it a URL or a key.
log() {
  echo "[backup] $*" >&2
}

# Stops the script with a message when a required variable is empty or unset.
# ${!name} is bash "indirect expansion": the value of the variable whose NAME is in $name.
require_env() {
  local name
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then
      log "missing required variable: ${name}"
      exit 1
    fi
  done
}

# Resolves where backups live. A plain path (/backups) is a local folder for tests; the
# default "r2:<bucket>" is Cloudflare R2. rclone reads a remote's settings from env vars
# named RCLONE_CONFIG_<REMOTE>_<OPTION>, so no config file with secrets ever hits the disk.
configure_remote() {
  BACKUP_REMOTE="${BACKUP_REMOTE:-r2:${R2_BUCKET:-}}"
  if [[ "${BACKUP_REMOTE}" == r2:* ]]; then
    require_env R2_BUCKET R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY
    export RCLONE_CONFIG_R2_TYPE=s3
    export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
    export RCLONE_CONFIG_R2_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
    export RCLONE_CONFIG_R2_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID}"
    export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY}"
    # The token is scoped to one bucket, so it may not list or create buckets: skip the check.
    export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
    export RCLONE_CONFIG_R2_ACL=private
  fi
  # No rclone.conf at all: every setting above comes from the environment.
  export RCLONE_CONFIG=/dev/null
}

# SQL that returns {"<table>": <exact row count>, ...} for every base table in `public`.
# query_to_xml runs a query built at runtime (one count(*) per table) inside one statement,
# so the counts can share the caller's transaction snapshot. %I quotes identifiers safely.
# shellcheck disable=SC2034  # used by the scripts that source this file
TABLE_COUNTS_SQL="
  SELECT coalesce(json_object_agg(table_name, row_count ORDER BY table_name), '{}'::json)
  FROM (
    SELECT table_name,
      (xpath('/row/c/text()', query_to_xml(
        format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name),
        false, true, '')))[1]::text::bigint AS row_count
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  ) counts;"
