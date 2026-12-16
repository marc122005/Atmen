# Putting Atmen online

Every step needs your own accounts, so nobody else can do them for you. Do them in this order.
Never paste a key into a chat, an issue or a commit: only into the screens named here (GIT-08).

## 1. Before anything else

- [ ] Every pull request is merged into `main`, and its checks are green.
- [ ] Review Egypt's data protection law (151/2020) for health data kept outside Egypt. **Until that is done, only made-up data goes in** (ENV-05).
- [ ] A lawyer has read `/privacy` and `/terms`, and the `[privacy email]` and `[support email]` in `messages/*.json` are real addresses.
- [ ] The placeholders of the landing page are replaced: the photos of three care cards (medical file, lab results, emergency card), the `[00]` numbers and the bracketed testimonials.
- [ ] You have a domain, and can change its DNS.
- [ ] You have a shared password manager. Two people of the team can open it (ENV-04).

## 2. Keys

Make each of these once for production, never the same value as on your computer. Save them in the password manager **before** you use them. Run this once for each:

```bash
node -p "crypto.randomBytes(32).toString('base64')"
```

| Name | If it is lost |
| --- | --- |
| `ENCRYPTION_KEY_V1` | National IDs, phones and private notes can never be read again |
| `HMAC_KEY` | Search and the "already used" checks stop working |
| `BETTER_AUTH_SECRET` | Everyone is signed out, and two-step sign-in has to be set up again |
| `CRON_SECRET` | Make a new one |
| `BACKUP_PASSPHRASE` | The backups can't be opened |

## 3. Supabase

A new project for production only, not the one for development.

1. New project, Postgres 17, on the Pro plan (daily backups, and it never pauses). Choose the region and write it down: Vercel has to be close to it.
2. SQL Editor: paste all of `prisma/setup/database.sql` and run it. It makes the `prisma` user and turns on `vector` and `btree_gist`.
3. SQL Editor: give that user a strong password from the password manager. `alter user prisma with password '…';`
4. Project Settings > Data API: off. The app only uses Prisma.
5. Database settings: turn on "Enforce SSL".
6. Copy the two pooler addresses. Vercel and GitHub only have IPv4, so never use the direct address.
   - `DATABASE_URL`: transaction pooler, port 6543, user `prisma.<project>`, ending in `?pgbouncer=true&sslmode=require`
   - `DIRECT_URL`: session pooler, port 5432, user `prisma.<project>`, ending in `?sslmode=require`
7. Storage: make three buckets. All of them private, with the limits on the bucket itself (FILE-05). They are the same as in `supabase/config.jsonc`:

| Bucket | Biggest file | Types |
| --- | --- | --- |
| `records` | 10 MB | `application/pdf`, `image/jpeg`, `image/png` |
| `avatars` | 2 MB | `image/jpeg`, `image/png`, `image/webp` |
| `licenses` | 10 MB | `application/pdf`, `image/jpeg`, `image/png` |

8. Project Settings > API keys: `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The second one opens everything.

## 4. The other services

| Service | What to do | Gives you |
| --- | --- | --- |
| Resend | Verify the domain (DNS), then make a key with "Sending access" | `RESEND_API_KEY`, `EMAIL_FROM` |
| Upstash | A new Redis database, in a region close to Vercel | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Sentry | A new project for production. Turn on "Prevent Storing of IP Addresses", and send alerts to the team (OPS-02) | `NEXT_PUBLIC_SENTRY_DSN` |

Paymob, the video provider, WhatsApp/SMS and the AI service aren't in the code yet. They get their steps here when they are built. Live Paymob keys will only ever go in production.

## 5. Vercel

1. Import the GitHub repository.
2. Settings > Git: the production branch is `main` (ENV-07).
3. Settings > Functions: the region closest to the Supabase project.
4. Settings > Environment Variables: every name in `.env.example`, for **Production** only and marked as sensitive. Leave out `TEST_DATABASE_URL`, `SHADOW_DATABASE_URL` and `FIRST_ADMIN_EMAIL`. `BETTER_AUTH_URL` is the real address, with `https://`.
5. For **Preview**, use the development project and its keys. A preview must never reach production data.
6. Settings > Domains: add the domain.
7. Deploy. `vercel.json` runs `prisma migrate deploy` first, in production only. If a migration fails, the old version stays online.

The scheduled jobs in `vercel.json` run every hour. The Hobby plan only allows daily ones, so this needs the Pro plan.

A migration has to work with the code before it as well as after it, because the old version still runs for a moment. To take something away, first deploy code that doesn't use it, and delete it in the next deploy.

## 6. The lists and the first admin

Once, on your own computer, with the production address in the terminal only. Don't put it in `.env`.

```bash
DIRECT_URL="…" FIRST_ADMIN_EMAIL="you@example.com" pnpm db:seed
```

It adds the specialties, the areas and one admin, and never made-up patients. Then open `/sign-in`, choose "Forgot password", and sign in at `/control-room`. Then turn on two-step sign-in in Settings: it is optional (decision 17), but an admin can change every account.

## 7. Backups and monitoring

- Backups: follow "Turning it on" in `docs/restore.md`, then do one restore (OPS-05).
- UptimeRobot: an HTTPS monitor on `https://<domain>/api/health`, every 5 minutes, with alerts to the team (OPS-01).
- The admin overview shows both with `UPTIMEROBOT_*` and `SENTRY_*` from `.env.example`.

## 8. Check it

- [ ] `https://<domain>/api/health` says `ok`.
- [ ] Sign up as a patient. The email arrives and its link opens the site.
- [ ] Add a record with a PDF, and open the PDF.
- [ ] Sign up as a doctor, approve the license as an admin, and sign in with two steps.
- [ ] Book a visit, and see it in the doctor's schedule.
- [ ] Vercel > Cron Jobs: the jobs of the last hour ended without errors.
- [ ] The test error arrives in Sentry without names or emails in it.

## Going back

Vercel > Deployments > the last good one > "Promote to Production". The database doesn't go back with it, which is why a migration has to work with the code before it.
