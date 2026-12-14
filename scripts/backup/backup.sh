#!/usr/bin/env bash
# Copies the database, encrypts the copy, and keeps it in a private bucket for 30 days (OPS-04).
# Run every day by .github/workflows/backup.yml. How to get the data back: docs/restore.md.
set -euo pipefail
source "$(dirname "$0")/storage.sh"
: "${BACKUP_DATABASE_URL:?the session pooler URL of the database}"
KEEP_DAYS=30

umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
name="atmen-$(date -u +%Y-%m-%dT%H%M%SZ).sql.gz.gpg"

# Only our own tables: Supabase makes its own again in a new project. Never on the disk unencrypted.
pg_dump --schema=public --no-owner --no-privileges --no-comments "$BACKUP_DATABASE_URL" |
  gzip |
  run_gpg --symmetric --cipher-algo AES256 --output "$work/copy"

# A bad copy must not push out the good ones.
check_copy "$work/copy"

storage POST "object/$BUCKET/$name" \
  --header "Content-Type: application/octet-stream" \
  --data-binary "@$work/copy" >/dev/null
echo "Saved $name ($(wc -c <"$work/copy" | tr -d ' ') bytes)."

oldest="atmen-$(date -u -d "$KEEP_DAYS days ago" +%Y-%m-%dT%H%M%SZ)"
for old in $(list_copies); do
  if [[ "$old" < "$oldest" ]]; then
    storage DELETE "object/$BUCKET/$old" >/dev/null
    echo "Deleted $old."
  fi
done
