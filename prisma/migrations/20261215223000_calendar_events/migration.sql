-- CreateEnum
CREATE TYPE "calendar_event_status" AS ENUM ('CONFIRMED', 'TENTATIVE', 'CANCELLED');

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "status" "calendar_event_status" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "calendar_events_appointment_id_key" ON "calendar_events"("appointment_id");

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma doesn't know about the rest, so it is written by hand (DATA-11).
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;

-- The visits that were confirmed before there was a calendar.
INSERT INTO "calendar_events" ("id", "appointment_id", "status", "starts_at", "ends_at", "updated_at")
SELECT gen_random_uuid(), "id", 'CONFIRMED', "starts_at", "ends_at", now()
FROM "appointments"
WHERE "patient_id" IS NOT NULL
  AND "deleted_at" IS NULL
  AND "status" IN ('CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW');
