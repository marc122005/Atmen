-- CreateEnum
CREATE TYPE "grantee_type" AS ENUM ('DOCTOR', 'CLINIC');

-- CreateEnum
CREATE TYPE "consent_status" AS ENUM ('REQUESTED', 'ACTIVE', 'REJECTED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "resuscitation_status" AS ENUM ('FULL_CODE', 'DNR', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "break_glass_method" AS ENUM ('QR', 'NFC', 'IN_APP');

-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('PENDING_REVIEW', 'JUSTIFIED', 'UNJUSTIFIED');

-- CreateEnum
CREATE TYPE "audit_action" AS ENUM ('RECORD_VIEWED', 'RECORD_CREATED', 'RECORD_AMENDED', 'RECORD_EXPORTED', 'FILE_URL_ISSUED', 'AI_QUERY', 'CONSENT_REQUESTED', 'CONSENT_GRANTED', 'CONSENT_REJECTED', 'CONSENT_REVOKED', 'ROLE_CHANGED', 'ACCOUNT_SUSPENDED', 'BREAK_GLASS_OPENED', 'LOGIN_SUCCEEDED', 'LOGIN_FAILED');

-- CreateTable
CREATE TABLE "consents" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "grantee_type" "grantee_type" NOT NULL,
    "grantee_doctor_id" UUID,
    "grantee_clinic_id" UUID,
    "requested_by_id" UUID NOT NULL,
    "status" "consent_status" NOT NULL DEFAULT 'REQUESTED',
    "scopes" "record_scope"[],
    "purpose" TEXT,
    "requested_duration_days" INTEGER,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(3),
    "starts_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_by_id" UUID,
    "revoke_reason" TEXT,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_profiles" (
    "patient_id" UUID NOT NULL,
    "blood_type" "blood_type",
    "resuscitation_status" "resuscitation_status" NOT NULL DEFAULT 'UNKNOWN',
    "organ_donor" BOOLEAN,
    "baseline_conditions" TEXT,
    "notes" TEXT,
    "qr_token_hash" TEXT NOT NULL,
    "qr_token_enc" TEXT NOT NULL,
    "nfc_tag_id" TEXT,
    "verified_by_doctor_id" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "emergency_profiles_pkey" PRIMARY KEY ("patient_id")
);

-- CreateTable
CREATE TABLE "emergency_contacts" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "phone_enc" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "emergency_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "break_glass_accesses" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "accessor_user_id" UUID,
    "accessor_name" TEXT,
    "accessor_license" TEXT,
    "method" "break_glass_method" NOT NULL,
    "reason" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "ip" INET,
    "user_agent" TEXT,
    "review_status" "review_status" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "break_glass_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
-- Edited by hand: PARTITION BY was added, because Prisma has no partitions (DATA-11). One table per
-- month, created below (AUDIT-04). Postgres needs the partition column, created_at, in the key.
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" UUID,
    "actor_role" "user_role",
    "action" "audit_action" NOT NULL,
    "patient_id" UUID,
    "clinic_id" UUID,
    "resource_type" TEXT NOT NULL,
    "resource_id" UUID,
    "ip" INET,
    "user_agent" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "prev_hash" TEXT,
    "hash" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id","created_at")
) PARTITION BY RANGE ("created_at");

-- CreateIndex
CREATE INDEX "consents_patient_id_status_idx" ON "consents"("patient_id", "status");

-- CreateIndex
CREATE INDEX "consents_grantee_doctor_id_status_expires_at_idx" ON "consents"("grantee_doctor_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "consents_grantee_clinic_id_status_expires_at_idx" ON "consents"("grantee_clinic_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "consents_requested_by_id_idx" ON "consents"("requested_by_id");

-- CreateIndex
CREATE INDEX "consents_revoked_by_id_idx" ON "consents"("revoked_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_profiles_qr_token_hash_key" ON "emergency_profiles"("qr_token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_profiles_nfc_tag_id_key" ON "emergency_profiles"("nfc_tag_id");

-- CreateIndex
CREATE INDEX "emergency_profiles_verified_by_doctor_id_idx" ON "emergency_profiles"("verified_by_doctor_id");

-- CreateIndex
CREATE INDEX "emergency_contacts_patient_id_idx" ON "emergency_contacts"("patient_id");

-- CreateIndex
CREATE INDEX "break_glass_accesses_patient_id_started_at_idx" ON "break_glass_accesses"("patient_id", "started_at");

-- CreateIndex
CREATE INDEX "break_glass_accesses_review_status_idx" ON "break_glass_accesses"("review_status");

-- CreateIndex
CREATE INDEX "break_glass_accesses_accessor_user_id_idx" ON "break_glass_accesses"("accessor_user_id");

-- CreateIndex
CREATE INDEX "break_glass_accesses_reviewed_by_id_idx" ON "break_glass_accesses"("reviewed_by_id");

-- CreateIndex
CREATE INDEX "audit_logs_patient_id_created_at_idx" ON "audit_logs"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_grantee_doctor_id_fkey" FOREIGN KEY ("grantee_doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_grantee_clinic_id_fkey" FOREIGN KEY ("grantee_clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_profiles" ADD CONSTRAINT "emergency_profiles_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_profiles" ADD CONSTRAINT "emergency_profiles_verified_by_doctor_id_fkey" FOREIGN KEY ("verified_by_doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_contacts" ADD CONSTRAINT "emergency_contacts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "break_glass_accesses" ADD CONSTRAINT "break_glass_accesses_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "break_glass_accesses" ADD CONSTRAINT "break_glass_accesses_accessor_user_id_fkey" FOREIGN KEY ("accessor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "break_glass_accesses" ADD CONSTRAINT "break_glass_accesses_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The audit log is insert-only (raw SQL: Prisma has no triggers or permissions, DATA-11).
-- The trigger covers every partition, also when one is changed directly (AUDIT-03).
CREATE FUNCTION "forbid_audit_change"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is insert-only';
END;
$$;

CREATE TRIGGER "audit_logs_insert_only" BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "forbid_audit_change"();

-- A second lock, which also stops TRUNCATE: the trigger can't. The app's user owns the table, so this
-- protects against mistakes and injected SQL, not against someone who can run any command as that user.
REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs" FROM CURRENT_USER;

-- Creates the partition for the month `day` is in (months start at midnight UTC). Safe to call again.
-- Used below and by the monthly job (JOB-04). A new partition needs its own permissions and row level
-- security, because it can also be used directly and takes neither from audit_logs.
CREATE FUNCTION "create_audit_log_partition"("day" date) RETURNS void
LANGUAGE plpgsql SET search_path = '' SET timezone = 'UTC' AS $$
DECLARE
  month_start timestamptz := date_trunc('month', "day"::timestamptz);
  partition text := 'audit_logs_' || to_char("day", 'YYYY_MM');
BEGIN
  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.audit_logs FOR VALUES FROM (%L) TO (%L)',
    partition, month_start, month_start + interval '1 month');
  EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON public.%I FROM CURRENT_USER', partition);
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', partition);
END;
$$;

-- This month and the next two, counted from today so a new database works in any year.
SELECT "create_audit_log_partition"((date_trunc('month', now() AT TIME ZONE 'UTC') + n * interval '1 month')::date)
FROM generate_series(0, 2) AS n;

-- Catches entries of a month without a partition, so a missed job can't stop the app from writing
-- its audit log. Should stay empty: once it has rows of a month, that month's partition can't be created.
CREATE TABLE "audit_logs_default" PARTITION OF "audit_logs" DEFAULT;
REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs_default" FROM CURRENT_USER;
ALTER TABLE "audit_logs_default" ENABLE ROW LEVEL SECURITY;

-- Unique for some rows only (raw SQL: partial indexes, DATA-11).
-- A patient has one open consent per doctor and per clinic. An expired consent stays open until its
-- status changes, so the consent service sets EXPIRED before a new request.
CREATE UNIQUE INDEX "consents_one_open_per_doctor"
  ON "consents" ("patient_id", "grantee_doctor_id")
  WHERE "status" IN ('REQUESTED', 'ACTIVE') AND "deleted_at" IS NULL
        AND "grantee_doctor_id" IS NOT NULL;

CREATE UNIQUE INDEX "consents_one_open_per_clinic"
  ON "consents" ("patient_id", "grantee_clinic_id")
  WHERE "status" IN ('REQUESTED', 'ACTIVE') AND "deleted_at" IS NULL
        AND "grantee_clinic_id" IS NOT NULL;

-- Rules between columns (raw SQL: Prisma has no CHECK constraints, DATA-11).
ALTER TABLE "consents"
  -- A consent is for exactly one doctor or one clinic, and says which.
  ADD CONSTRAINT "consents_one_grantee" CHECK (
    ("grantee_type" = 'DOCTOR' AND "grantee_doctor_id" IS NOT NULL AND "grantee_clinic_id" IS NULL)
    OR ("grantee_type" = 'CLINIC' AND "grantee_clinic_id" IS NOT NULL AND "grantee_doctor_id" IS NULL)
  ),
  ADD CONSTRAINT "consents_valid_range" CHECK ("expires_at" > "starts_at"),
  -- Access is never open-ended.
  ADD CONSTRAINT "consents_active_has_dates"
    CHECK ("status" <> 'ACTIVE' OR ("starts_at" IS NOT NULL AND "expires_at" IS NOT NULL));

ALTER TABLE "break_glass_accesses"
  ADD CONSTRAINT "break_glass_accesses_valid_range" CHECK ("expires_at" > "started_at"),
  -- It is always known who opened the card.
  ADD CONSTRAINT "break_glass_accesses_has_accessor"
    CHECK ("accessor_user_id" IS NOT NULL OR "accessor_name" IS NOT NULL);

-- Row level security, on with no policies: only the app's own database user can read these tables.
ALTER TABLE "consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "emergency_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "emergency_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "break_glass_accesses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
