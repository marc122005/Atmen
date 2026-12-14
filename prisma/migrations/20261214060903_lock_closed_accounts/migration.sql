-- A patient can close their account (PRIV-07): the file is locked, never deleted, and closing is in the audit log.
ALTER TYPE "audit_action" ADD VALUE 'ACCOUNT_CLOSED';
ALTER TABLE "patients" ADD COLUMN     "locked_at" TIMESTAMPTZ(3);
