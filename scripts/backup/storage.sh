# Shared by backup.sh and restore.sh: the private bucket with the copies, over the Supabase Storage API.
: "${BACKUP_STORAGE_URL:?the URL of the Supabase project that keeps the copies}"
: "${BACKUP_STORAGE_KEY:?the service role key of that project}"
: "${BACKUP_PASSPHRASE:?the password of the copies}"

BUCKET="${BACKUP_BUCKET:-backups}"
NAME_PATTERN='atmen-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z\.sql\.gz\.gpg'

# storage METHOD PATH [more curl options]
storage() {
  local method=$1 path=$2
  shift 2
  curl --fail-with-body --silent --show-error --retry 3 --request "$method" \
    --header "apikey: $BACKUP_STORAGE_KEY" \
    --header "Authorization: Bearer $BACKUP_STORAGE_KEY" \
    "$@" "$BACKUP_STORAGE_URL/storage/v1/$path"
}

# The names of all copies, oldest first. The date is in the name.
list_copies() {
  local answer
  answer=$(storage POST "object/list/$BUCKET" \
    --header "Content-Type: application/json" \
    --data '{"prefix":"","limit":1000}')
  grep -oE "\"name\":\"$NAME_PATTERN\"" <<<"$answer" | cut -d '"' -f 4 | sort || true
}

# The password goes through a file descriptor, so it isn't in the list of running programs.
run_gpg() {
  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<<"$BACKUP_PASSPHRASE"
}

# Fails when a copy can't be opened or stops halfway.
check_copy() {
  run_gpg --decrypt "$1" | gzip -dc | tail -n 20 | grep "PostgreSQL database dump complete" >/dev/null
}
