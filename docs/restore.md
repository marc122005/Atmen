# Backups, and getting the data back

Every night `.github/workflows/backup.yml` copies the database, encrypts the copy (AES-256) and puts it in a private bucket. Copies older than 30 days are deleted (OPS-04).

**What is not in it**

- The uploaded files (PDFs, pictures, licenses). They are in Supabase Storage, and only the database is copied.
- The keys. Without `ENCRYPTION_KEY_V1`, `HMAC_KEY` and `BETTER_AUTH_SECRET` the restored database opens, but its sensitive fields can't be read.

## Turning it on

1. Make a Supabase project only for the copies, so that losing the main one doesn't lose them too. In it, a **private** bucket called `backups` that allows files as big as your database.
2. GitHub > Settings > Secrets and variables > Actions > Secrets:

| Secret | Value |
| --- | --- |
| `BACKUP_DATABASE_URL` | The same as `DIRECT_URL` in production (session pooler, port 5432) |
| `BACKUP_STORAGE_URL` | The URL of the project for the copies |
| `BACKUP_STORAGE_KEY` | The service role key of that project |
| `BACKUP_PASSPHRASE` | A long random password, also in the password manager |

3. On the "Variables" tab: `BACKUPS_ENABLED` = `true`.
4. Actions > Backup > "Run workflow", and look for "Saved atmen-…".

GitHub emails you when it fails. In a public repository it also turns scheduled workflows off after 60 days without activity: turn it on again under Actions.

## Trying it, once a month (OPS-05)

Never on the live database. The script refuses a database that isn't empty.

1. Make a new, empty Supabase project, or a local database:

```bash
docker exec supabase_db_atmen psql -U postgres -c "create database atmen_restore"
docker exec -i supabase_db_atmen psql -U postgres -d atmen_restore < prisma/setup/database.sql
```

2. Run this in Bash, with PostgreSQL 17, `gpg` and `curl` installed. The values are the ones above:

```bash
export BACKUP_STORAGE_URL="…" BACKUP_STORAGE_KEY="…" BACKUP_PASSPHRASE="…"
export RESTORE_DATABASE_URL="postgresql://prisma:prisma@localhost:54322/atmen_restore"
bash scripts/backup/restore.sh
```

It takes the latest copy. For an older one, add its name: `bash scripts/backup/restore.sh atmen-2026-12-14T013000Z.sql.gz.gpg`.

3. Compare the numbers it prints with the admin overview, and the time of the last audit log entry with the time of the copy.
4. Delete the trial database, because it holds real patient data. Add a line to the table below.

## When it is real

1. Close the site first, so nothing new is written: Vercel > Settings > Pause Project.
2. Make a new Supabase project with steps 1 to 7 of `docs/deploy.md`. Leave the old one as it is, for finding out what happened.
3. Run the restore with the new project's `DIRECT_URL` as `RESTORE_DATABASE_URL`.
4. In Vercel, change `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and deploy. Keep the encryption keys as they are.
5. Anything between the last copy and the problem is lost. Tell the team which hours, and after a leak follow OPS-06.

## Restores so far

| Date | Copy | Where | Result |
| --- | --- | --- | --- |
| 2026-12-14 | Local development data, made-up patients | A separate local database | Worked. Same tables, constraints, triggers and row counts |
