# Atmen | أطمن — context for AI coding agents

Healthcare platform: Patient, Doctor and Clinic portals + hidden Admin console. Arabic + English (RTL).
Stack: Next.js App Router + TypeScript strict, tRPC + Zod, Prisma + Supabase Postgres + pgvector (Data API off, Prisma only), Better Auth (not Supabase Auth),
Tailwind + shadcn/ui, TanStack Query, React Hook Form, Zustand, next-intl, Supabase Storage,
Upstash Redis + QStash, Paymob, Vercel AI SDK, Vitest + Playwright, Sentry, pino.

Full rules: docs/engineering-rules.md · DB: docs/database-design.md · UI: docs/ui-ux.md
Decisions: docs/decisions.md · Task plan: docs/implementation-plan.md (work one task at a time, in order)
Screens: docs/screens/*.png (one PNG per approved screen). Open the matching PNG before building any UI.
Read the relevant doc before starting a task. If a task conflicts with these docs, stop and ask.

## Non-negotiable rules
- Server-only code (Prisma, secrets, crypto) lives in src/server/ and starts with `import "server-only"`.
- tRPC routers stay thin; business logic goes in src/server/services/. Zod schemas live in src/schemas/ and are shared by forms and procedures.
- Only use base procedures: publicProcedure, protectedProcedure, roleProcedure, clinicProcedure, adminProcedure. userId, clinicId and role come from the session, never from input.
- Any access to another person's patient data goes through assertConsent({ patientId, scope }) and writes an audit log. Unauthorized access returns NOT_FOUND.
- Clinic tables are queried only through ctx.clinicDb (auto clinicId filter).
- Prisma: uuid(7) ids, @db.Timestamptz(3), snake_case via @@map/@map, enums for statuses, money as integer piasters, soft delete (deletedAt) for medical records, appointments, invoices, consents. Medical records are never edited: corrections are new rows with supersedesId.
- Never `prisma db push` outside local. Never edit a merged migration. Raw SQL (exclusion constraints, triggers, partitions, partial indexes) goes in migrations made with --create-only, with a comment.
- Store times in UTC, display in Africa/Cairo. Recurring availability is stored as local weekday + time + timezone. All time math goes through src/lib/time.ts (date-fns-tz).
- Sensitive fields (national ID, phone, private notes, restricted records) are encrypted with src/server/lib/encryption.ts (AES-256-GCM, `v1:iv:tag:ciphertext`) plus an HMAC blind index for search/unique.
- No PII or medical data in logs, Sentry or URLs. Use the pino logger, never console.log.
- Files: private buckets, signed upload URL, magic-byte type check, 5-minute signed view URL issued after assertConsent + audit log.
- AI: answers only from the patient's own records with server-verified citations, green AI card + "not a diagnosis" line, emergency symptoms -> tell the user to call 123 first. Agents act only after a confirm button in the UI and call the same services with the user's own permissions.
- UI: colors/fonts from tokens in globals.css only (no hex in components), shadcn/ui components, every string from messages/ar.json + messages/en.json, logical Tailwind props (ms/me/ps/pe/start/end), 4 states per data screen (loading/empty/error/success), 44px touch targets, WCAG AA contrast.
- No `any`, no `@ts-ignore`. Conventional Commits. Every bug fix comes with a test.
