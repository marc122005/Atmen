-- CreateEnum
CREATE TYPE "clinic_member_role" AS ENUM ('OWNER', 'DOCTOR', 'STAFF');

-- CreateEnum
CREATE TYPE "member_status" AS ENUM ('INVITED', 'ACTIVE', 'REMOVED');

-- CreateEnum
CREATE TYPE "link_status" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "visit_type" AS ENUM ('IN_CLINIC', 'TELEHEALTH');

-- CreateEnum
CREATE TYPE "exception_type" AS ENUM ('TIME_OFF', 'EXTRA_HOURS');

-- CreateEnum
CREATE TYPE "appointment_status" AS ENUM ('REQUESTED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'DECLINED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "booking_source" AS ENUM ('PATIENT_APP', 'AI_AGENT', 'CLINIC_DESK', 'DOCTOR');

-- CreateEnum
CREATE TYPE "urgency_level" AS ENUM ('ROUTINE', 'SOON', 'URGENT');

-- CreateTable
CREATE TABLE "clinics" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "license_number" TEXT NOT NULL,
    "verification_status" "verification_status" NOT NULL DEFAULT 'PENDING',
    "phone" TEXT,
    "email" TEXT,
    "logo_file_id" UUID,
    "ai_settings" JSONB NOT NULL DEFAULT '{}',
    "verified_at" TIMESTAMPTZ(3),
    "verified_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_branches" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "area_id" UUID NOT NULL,
    "address_line" TEXT NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "phone" TEXT,
    "working_hours" JSONB NOT NULL DEFAULT '{}',
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Cairo',
    "is_main" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_members" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "member_role" "clinic_member_role" NOT NULL,
    "status" "member_status" NOT NULL DEFAULT 'INVITED',
    "default_branch_id" UUID,
    "job_title" TEXT,
    "salary_piasters" INTEGER,
    "joined_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_invitations" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "member_role" "clinic_member_role" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "invited_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_patients" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "patient_id" UUID,
    "file_number" TEXT,
    "full_name" TEXT NOT NULL,
    "phone_enc" TEXT,
    "phone_hash" TEXT,
    "date_of_birth" DATE,
    "sex" "sex",
    "allergies_note" TEXT,
    "chronic_conditions_note" TEXT,
    "link_status" "link_status" NOT NULL DEFAULT 'PENDING',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_rules" (
    "id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "clinic_id" UUID,
    "branch_id" UUID,
    "visit_type" "visit_type" NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "start_time" TIME(0) NOT NULL,
    "end_time" TIME(0) NOT NULL,
    "slot_minutes" INTEGER NOT NULL,
    "buffer_minutes" INTEGER NOT NULL DEFAULT 0,
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Cairo',
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "availability_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_exceptions" (
    "id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "type" "exception_type" NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "availability_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "patient_id" UUID,
    "clinic_patient_id" UUID,
    "clinic_id" UUID,
    "branch_id" UUID,
    "room_id" UUID,
    "service_id" UUID,
    "visit_type" "visit_type" NOT NULL,
    "status" "appointment_status" NOT NULL DEFAULT 'REQUESTED',
    "source" "booking_source" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "urgency" "urgency_level",
    "urgency_note" TEXT,
    "fee_piasters" INTEGER,
    "booked_by_id" UUID NOT NULL,
    "idempotency_key" TEXT,
    "proposed_starts_at" TIMESTAMPTZ(3),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "checked_in_at" TIMESTAMPTZ(3),
    "queue_number" INTEGER,
    "reminder_sent_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_sessions" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_room_id" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "video_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_reviews" (
    "id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "rating" SMALLINT NOT NULL,
    "comment" TEXT,
    "is_hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "doctor_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clinics_license_number_key" ON "clinics"("license_number");

-- CreateIndex
CREATE INDEX "clinics_owner_user_id_idx" ON "clinics"("owner_user_id");

-- CreateIndex
CREATE INDEX "clinics_verified_by_id_idx" ON "clinics"("verified_by_id");

-- CreateIndex
CREATE INDEX "clinics_logo_file_id_idx" ON "clinics"("logo_file_id");

-- CreateIndex
CREATE INDEX "clinic_branches_area_id_idx" ON "clinic_branches"("area_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_branches_clinic_id_id_key" ON "clinic_branches"("clinic_id", "id");

-- CreateIndex
CREATE INDEX "rooms_clinic_id_branch_id_idx" ON "rooms"("clinic_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_branch_id_name_key" ON "rooms"("branch_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_branch_id_id_key" ON "rooms"("branch_id", "id");

-- CreateIndex
CREATE INDEX "clinic_members_user_id_idx" ON "clinic_members"("user_id");

-- CreateIndex
CREATE INDEX "clinic_members_clinic_id_default_branch_id_idx" ON "clinic_members"("clinic_id", "default_branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_members_clinic_id_user_id_key" ON "clinic_members"("clinic_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_invitations_token_hash_key" ON "clinic_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "clinic_invitations_clinic_id_email_idx" ON "clinic_invitations"("clinic_id", "email");

-- CreateIndex
CREATE INDEX "clinic_invitations_invited_by_id_idx" ON "clinic_invitations"("invited_by_id");

-- CreateIndex
CREATE INDEX "clinic_patients_clinic_id_phone_hash_idx" ON "clinic_patients"("clinic_id", "phone_hash");

-- CreateIndex
CREATE INDEX "clinic_patients_patient_id_idx" ON "clinic_patients"("patient_id");

-- CreateIndex
CREATE INDEX "clinic_patients_created_by_id_idx" ON "clinic_patients"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_patients_clinic_id_file_number_key" ON "clinic_patients"("clinic_id", "file_number");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_patients_clinic_id_id_key" ON "clinic_patients"("clinic_id", "id");

-- CreateIndex
CREATE INDEX "availability_rules_doctor_id_weekday_idx" ON "availability_rules"("doctor_id", "weekday");

-- CreateIndex
CREATE INDEX "availability_rules_clinic_id_branch_id_idx" ON "availability_rules"("clinic_id", "branch_id");

-- CreateIndex
CREATE INDEX "availability_exceptions_doctor_id_starts_at_idx" ON "availability_exceptions"("doctor_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_idempotency_key_key" ON "appointments"("idempotency_key");

-- CreateIndex
CREATE INDEX "appointments_doctor_id_starts_at_idx" ON "appointments"("doctor_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_patient_id_starts_at_idx" ON "appointments"("patient_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_starts_at_idx" ON "appointments"("clinic_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_status_idx" ON "appointments"("clinic_id", "status");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_clinic_patient_id_idx" ON "appointments"("clinic_id", "clinic_patient_id");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_branch_id_idx" ON "appointments"("clinic_id", "branch_id");

-- CreateIndex
CREATE INDEX "appointments_branch_id_room_id_idx" ON "appointments"("branch_id", "room_id");

-- CreateIndex
CREATE INDEX "appointments_service_id_idx" ON "appointments"("service_id");

-- CreateIndex
CREATE INDEX "appointments_booked_by_id_idx" ON "appointments"("booked_by_id");

-- CreateIndex
CREATE INDEX "appointments_cancelled_by_id_idx" ON "appointments"("cancelled_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "video_sessions_appointment_id_key" ON "video_sessions"("appointment_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_reviews_appointment_id_key" ON "doctor_reviews"("appointment_id");

-- CreateIndex
CREATE INDEX "doctor_reviews_doctor_id_idx" ON "doctor_reviews"("doctor_id");

-- CreateIndex
CREATE INDEX "doctor_reviews_patient_id_idx" ON "doctor_reviews"("patient_id");

-- CreateIndex
CREATE INDEX "sessions_active_clinic_id_idx" ON "sessions"("active_clinic_id");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_active_clinic_id_fkey" FOREIGN KEY ("active_clinic_id") REFERENCES "clinics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_branches" ADD CONSTRAINT "clinic_branches_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_branches" ADD CONSTRAINT "clinic_branches_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_clinic_id_branch_id_fkey" FOREIGN KEY ("clinic_id", "branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_members" ADD CONSTRAINT "clinic_members_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_members" ADD CONSTRAINT "clinic_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_members" ADD CONSTRAINT "clinic_members_clinic_id_default_branch_id_fkey" FOREIGN KEY ("clinic_id", "default_branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_invitations" ADD CONSTRAINT "clinic_invitations_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_invitations" ADD CONSTRAINT "clinic_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_patients" ADD CONSTRAINT "clinic_patients_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_patients" ADD CONSTRAINT "clinic_patients_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_patients" ADD CONSTRAINT "clinic_patients_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_clinic_id_branch_id_fkey" FOREIGN KEY ("clinic_id", "branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_clinic_patient_id_fkey" FOREIGN KEY ("clinic_id", "clinic_patient_id") REFERENCES "clinic_patients"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_branch_id_fkey" FOREIGN KEY ("clinic_id", "branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_branch_id_room_id_fkey" FOREIGN KEY ("branch_id", "room_id") REFERENCES "rooms"("branch_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_booked_by_id_fkey" FOREIGN KEY ("booked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_sessions" ADD CONSTRAINT "video_sessions_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_reviews" ADD CONSTRAINT "doctor_reviews_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_reviews" ADD CONSTRAINT "doctor_reviews_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_reviews" ADD CONSTRAINT "doctor_reviews_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- No double booking (raw SQL: Prisma has no exclusion constraints, DATA-11).
-- A doctor can't have two active appointments that overlap, even when both are booked at the same
-- moment (TIME-01). ends_at already includes the break after the visit (TIME-02). '[)' leaves out the
-- end itself, so one visit can start exactly when another ends.
-- Finished, cancelled, declined, missed and deleted appointments don't count, so their time is free (TIME-03).
-- The btree_gist extension this needs was installed by the first migration.
ALTER TABLE "appointments"
  ADD CONSTRAINT "no_overlapping_appointments"
  EXCLUDE USING gist (
    "doctor_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("status" IN ('REQUESTED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS')
         AND "deleted_at" IS NULL);

-- Unique for some rows only (raw SQL: partial indexes, DATA-11).
-- A clinic has at most one main branch.
CREATE UNIQUE INDEX "clinic_branches_one_main"
  ON "clinic_branches" ("clinic_id") WHERE "is_main";

-- A clinic links each Atmen patient once. People without an Atmen file are not limited.
CREATE UNIQUE INDEX "clinic_patients_one_link"
  ON "clinic_patients" ("clinic_id", "patient_id") WHERE "patient_id" IS NOT NULL;

-- Rules between columns (raw SQL: Prisma has no CHECK constraints, DATA-11).
-- Postgres skips a foreign key on two columns when one of them is empty. The "_needs_" checks close
-- that gap: a branch or clinic patient always comes with its clinic, and a room with its branch.
ALTER TABLE "clinic_members"
  ADD CONSTRAINT "clinic_members_salary_not_negative" CHECK ("salary_piasters" >= 0);

-- A link that was accepted or revoked is always a link to someone.
ALTER TABLE "clinic_patients"
  ADD CONSTRAINT "clinic_patients_link_needs_patient"
    CHECK ("link_status" = 'PENDING' OR "patient_id" IS NOT NULL);

ALTER TABLE "availability_rules"
  ADD CONSTRAINT "availability_rules_weekday" CHECK ("weekday" BETWEEN 0 AND 6),
  -- An end time of 00:00 is midnight at the end of the day.
  ADD CONSTRAINT "availability_rules_valid_hours"
    CHECK ("start_time" < "end_time" OR "end_time" = '00:00'),
  ADD CONSTRAINT "availability_rules_valid_slot"
    CHECK ("slot_minutes" > 0 AND "buffer_minutes" >= 0),
  ADD CONSTRAINT "availability_rules_valid_dates" CHECK ("valid_to" >= "valid_from"),
  ADD CONSTRAINT "availability_rules_in_clinic_needs_branch"
    CHECK ("visit_type" <> 'IN_CLINIC' OR "branch_id" IS NOT NULL),
  ADD CONSTRAINT "availability_rules_branch_needs_clinic"
    CHECK ("branch_id" IS NULL OR "clinic_id" IS NOT NULL);

ALTER TABLE "availability_exceptions"
  ADD CONSTRAINT "availability_exceptions_valid_range" CHECK ("ends_at" > "starts_at");

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_has_patient"
    CHECK ("patient_id" IS NOT NULL OR "clinic_patient_id" IS NOT NULL),
  ADD CONSTRAINT "appointments_valid_range" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "appointments_fee_not_negative" CHECK ("fee_piasters" >= 0),
  ADD CONSTRAINT "appointments_clinic_patient_needs_clinic"
    CHECK ("clinic_patient_id" IS NULL OR "clinic_id" IS NOT NULL),
  ADD CONSTRAINT "appointments_branch_needs_clinic"
    CHECK ("branch_id" IS NULL OR "clinic_id" IS NOT NULL),
  ADD CONSTRAINT "appointments_room_needs_branch"
    CHECK ("room_id" IS NULL OR "branch_id" IS NOT NULL);

ALTER TABLE "doctor_reviews"
  ADD CONSTRAINT "doctor_reviews_rating" CHECK ("rating" BETWEEN 1 AND 5);

-- Row level security, on with no policies: only the app's own database user can read these tables.
ALTER TABLE "clinics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinic_branches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rooms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinic_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinic_invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinic_patients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "availability_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "availability_exceptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "video_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "doctor_reviews" ENABLE ROW LEVEL SECURITY;
