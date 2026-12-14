#!/usr/bin/env bash
# Puts the latest copy, or the one named, into an empty database (OPS-05). See docs/restore.md.
#   bash scripts/backup/restore.sh [atmen-….sql.gz.gpg]
set -euo pipefail
source "$(dirname "$0")/storage.sh"
: "${RESTORE_DATABASE_URL:?the URL of the separate, empty database}"

query() { psql "$RESTORE_DATABASE_URL" --no-psqlrc --tuples-only --no-align --command "$1"; }

# Never on top of a database that is in use.
if [[ "$(query "select count(*) from pg_class where relnamespace = 'public'::regnamespace" | tr -d '\r')" != 0 ]]; then
  echo "That database is not empty. Make a new one: nothing was changed." >&2
  exit 1
fi

name=${1:-$(list_copies | tail -n 1)}
if [[ ! "$name" =~ ^$NAME_PATTERN$ ]]; then
  echo "No copy found." >&2
  exit 1
fi

umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
storage GET "object/$BUCKET/$name" --output "$work/copy"

check_copy "$work/copy"

# All or nothing. The schema itself is already there.
run_gpg --decrypt "$work/copy" | gzip -dc | sed '/^CREATE SCHEMA public;$/d' |
  psql "$RESTORE_DATABASE_URL" --no-psqlrc --quiet --single-transaction \
    --set ON_ERROR_STOP=1 >/dev/null

echo "Restored $name:"
query "select 'migrations: ' || count(*) from _prisma_migrations where finished_at is not null
  union all select 'users: ' || count(*) from users
  union all select 'patients: ' || count(*) from patients
  union all select 'medical records: ' || count(*) from medical_records
  union all select 'appointments: ' || count(*) from appointments
  union all select 'audit log entries: ' || count(*) || ', the last at ' || coalesce(max(created_at)::text, '-') from audit_logs"
