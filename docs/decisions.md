# Atmen | أطمن — Decisions (Task 0.1)

Status: **PROPOSED**. Review each row, change what you disagree with, then set Status to **DECIDED** and the date. Code that depends on a row must not start until that row is DECIDED.

| # | Decision | Proposed answer | Status | Date |
|---|---|---|---|---|
| 1 | Phone login vs encrypted phone (Better Auth phone plugin stores plaintext) | Login with email. Phone stored encrypted + HMAC blind index, used for OTP only. Phone login postponed. | PROPOSED | |
| 2 | Doctor with a private clinic | The doctor is the OWNER member of their own clinic. | PROPOSED | |
| 3 | Statuses in the appointments exclusion constraint | REQUESTED, CONFIRMED, CHECKED_IN, IN_PROGRESS | PROPOSED | |
| 4 | Room double-booking constraint | Postponed (not in the first version). | PROPOSED | |
| 5 | LLM provider | A provider whose API does not train on customer data (PRIV-06). Name: ______ | PROPOSED | |
| 6 | Embedding model and vector dimension | Model: ______ · Dimension: ______ (used in `document_chunks.embedding`) | PROPOSED | |
| 7 | Python AI service | FastAPI service for document extraction + chunk/embed (ARCH-07). Agents stay in Next.js with the AI SDK. | PROPOSED | |
| 8 | Telehealth video provider | ______ (e.g. Daily, LiveKit or Jitsi) | PROPOSED | |
| 9 | WhatsApp / SMS provider | ______ (must have a sandbox for testing) | PROPOSED | |
| 10 | Email provider | ______ (e.g. Resend) | PROPOSED | |
| 11 | Locale in URLs | Locale stored in a cookie (`NEXT_LOCALE`, one year), not in the URL. Arabic is the default. Both languages use Western digits (12,450), as in the approved screens. | DECIDED | 2026-12-12 |
| 12 | Break-glass access: who can use it | Logged-in APPROVED doctors only, with a written reason, 60 minutes, Emergency Profile only. | PROPOSED | |
| 13 | Prisma + partitioned audit_logs drift | Verify in task 1.5 that `prisma migrate dev` shows no drift after the partition SQL. | PROPOSED | |
| 14 | Database host | **Supabase** (managed Postgres 17 + Storage). Prisma connects as a dedicated `prisma` user: app uses the transaction pooler (port 6543, `?pgbouncer=true`), migrations use the session pooler (port 5432). Data API turned off; RLS enabled on every table with no policies. Separate Supabase projects for dev and production (the existing "marc122005's Project" belongs to another app and is not used). Local dev with the Supabase CLI. | DECIDED | 2026-12-11 |
| 15 | Auth provider with Supabase | Keep **Better Auth** (Engineering Rules AUTH-01..11). Supabase Auth is not used. | PROPOSED | |
