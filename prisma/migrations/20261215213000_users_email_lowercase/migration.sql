-- One account for each email, of whatever kind. "users_email_key" already refuses the same text twice, but to
-- Postgres "A@x.com" and "a@x.com" are different. With only lowercase allowed, that index covers both.
-- The app has always saved emails in lowercase. Prisma has no CHECK constraints, so it is written by hand (DATA-11).
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_is_lowercase" CHECK ("email" = lower("email"));
