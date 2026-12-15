# Atmen | أطمن — Decisions (Task 0.1)

Status: **PROPOSED**. Review each row, change what you disagree with, then set Status to **DECIDED** and the date. Code that depends on a row must not start until that row is DECIDED.

| # | Decision | Proposed answer | Status | Date |
|---|---|---|---|---|
| 1 | Phone login vs encrypted phone (Better Auth phone plugin stores plaintext) | Login with email. Phone stored encrypted + HMAC blind index, used for OTP only. Phone login postponed; no custom phone login endpoint in the first version. | DECIDED | 2026-12-12 |
| 2 | Doctor with a private clinic | The doctor is the OWNER member of their own clinic. | DECIDED | 2026-12-12 |
| 3 | Statuses in the appointments exclusion constraint | REQUESTED, CONFIRMED, CHECKED_IN, IN_PROGRESS | DECIDED | 2026-12-12 |
| 4 | Room double-booking constraint | Postponed (not in the first version). | DECIDED | 2026-12-12 |
| 5 | LLM provider | A provider whose API does not train on customer data (PRIV-06). Name: ______ | PROPOSED | |
| 6 | Embedding model and vector dimension | Model: **BGE-M3** (`BAAI/bge-m3`, MIT licence), run inside the Python AI service, so record text is not sent to another company for search. Dimension: **1024**, i.e. `vector(1024)` in `document_chunks.embedding`. | DECIDED | 2026-12-12 |
| 7 | Python AI service | FastAPI service for document extraction + chunk/embed (ARCH-07). Agents stay in Next.js with the AI SDK. | DECIDED | 2026-12-12 |
| 8 | Telehealth video provider | ______ (e.g. Daily, LiveKit or Jitsi) | PROPOSED | |
| 9 | WhatsApp / SMS provider | ______ (must have a sandbox for testing) | PROPOSED | |
| 10 | Email provider | **Resend** | DECIDED | 2026-12-12 |
| 11 | Locale in URLs | Locale stored in a cookie (`NEXT_LOCALE`, one year), not in the URL. Arabic is the default. Both languages use Western digits (12,450), as in the approved screens. | DECIDED | 2026-12-12 |
| 12 | Break-glass access: who can use it | Logged-in APPROVED doctors only, with a written reason, 60 minutes, Emergency Profile only. | DECIDED | 2026-12-13 |
| 13 | Prisma + partitioned audit_logs drift | Verified in task 1.5 (Prisma 7.10): no drift after the partition SQL, so `audit_logs` stays in the Prisma schema. | DECIDED | 2026-12-12 |
| 14 | Database host | **Supabase** (managed Postgres 17 + Storage). Prisma connects as a dedicated `prisma` user: app uses the transaction pooler (port 6543, `?pgbouncer=true`), migrations use the session pooler (port 5432). Data API turned off; RLS enabled on every table with no policies. Separate Supabase projects for dev and production (the existing "marc122005's Project" belongs to another app and is not used). Local dev with the Supabase CLI. | DECIDED | 2026-12-11 |
| 15 | Auth provider with Supabase | Keep **Better Auth** (Engineering Rules AUTH-01..11). Supabase Auth is not used. | DECIDED | 2026-12-12 |
| 16 | Account statuses (`users.status`) | PENDING, APPROVED, REJECTED, SUSPENDED. A license keeps its own separate status on the doctor or clinic. Closing an account (PRIV-07) has no status yet; add one in a new migration when that is built. | DECIDED | 2026-12-12 |
| 17 | Two-step sign-in (AUTH-04) | Optional for every role, admins too. Everyone turns it on and off in their settings, with their password. Replaces the mandatory 2FA in the task plan (2.5, 8.1). | DECIDED | 2026-12-14 |
| 18 | Sign-up with an email that has an account | It is refused, and the form says that the email is registered. One email is one account, of whatever kind (patient, doctor, clinic, staff, admin): a unique index, and a CHECK that keeps emails lowercase. This does tell whoever asks that the email is on Atmen; the limit on sign-ups (AUTH-07) keeps it from being used on many addresses. | DECIDED | 2026-12-15 |
| 19 | Account type at sign-in | It has to be the type of the account. Otherwise nobody is signed in, and the page says that the type doesn't match. Only after a correct password or passkey, so AUTH-09 still holds for everyone else. Clinic staff choose Clinic. | DECIDED | 2026-12-15 |
