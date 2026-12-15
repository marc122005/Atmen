-- CreateEnum
CREATE TYPE "invitation_status" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- AlterTable
ALTER TABLE "clinic_invitations"
  ADD COLUMN "status" "invitation_status" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "rejected_at" TIMESTAMPTZ(3);

-- The ones from before there was a status.
UPDATE "clinic_invitations" SET "status" = 'ACCEPTED' WHERE "accepted_at" IS NOT NULL;
