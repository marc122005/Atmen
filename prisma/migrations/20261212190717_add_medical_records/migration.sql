-- CreateEnum
CREATE TYPE "record_type" AS ENUM ('VISIT_NOTE', 'DIAGNOSIS', 'LAB_REPORT', 'IMAGING', 'PRESCRIPTION', 'ALLERGY', 'MEDICATION');

-- CreateEnum
CREATE TYPE "record_scope" AS ENUM ('VISITS', 'DIAGNOSES', 'LABS', 'IMAGING', 'PRESCRIPTIONS', 'MEDICATIONS', 'ALLERGIES', 'FAMILY_HISTORY', 'MENTAL_HEALTH');

-- CreateEnum
CREATE TYPE "record_source" AS ENUM ('DOCTOR', 'CLINIC', 'PATIENT_UPLOAD', 'AI_EXTRACTED');

-- CreateEnum
CREATE TYPE "record_sensitivity" AS ENUM ('NORMAL', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "record_status" AS ENUM ('ACTIVE', 'SUPERSEDED', 'ENTERED_IN_ERROR');

-- CreateEnum
CREATE TYPE "diagnosis_status" AS ENUM ('ACTIVE', 'CHRONIC', 'RESOLVED');

-- CreateEnum
CREATE TYPE "lab_flag" AS ENUM ('NORMAL', 'LOW', 'HIGH', 'CRITICAL_LOW', 'CRITICAL_HIGH', 'ABNORMAL');

-- CreateEnum
CREATE TYPE "imaging_modality" AS ENUM ('XRAY', 'CT', 'MRI', 'ULTRASOUND', 'MAMMOGRAPHY', 'OTHER');

-- CreateEnum
CREATE TYPE "allergy_category" AS ENUM ('DRUG', 'FOOD', 'ENVIRONMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "allergy_severity" AS ENUM ('MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING');

-- CreateEnum
CREATE TYPE "amendment_status" AS ENUM ('OPEN', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "file_purpose" AS ENUM ('LAB_REPORT', 'IMAGING', 'PRESCRIPTION', 'MEDICAL_DOCUMENT', 'LICENSE', 'AVATAR', 'CLINIC_LOGO');

-- CreateEnum
CREATE TYPE "file_status" AS ENUM ('PENDING_UPLOAD', 'READY', 'REJECTED');

-- CreateEnum
CREATE TYPE "family_relationship" AS ENUM ('PARENT', 'CHILD', 'SIBLING', 'SPOUSE', 'GRANDPARENT', 'GRANDCHILD', 'OTHER');

-- CreateEnum
CREATE TYPE "proxy_access" AS ENUM ('NONE', 'VIEW', 'MANAGE');

-- CreateTable
CREATE TABLE "medical_records" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "type" "record_type" NOT NULL,
    "scope" "record_scope" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "details_enc" TEXT,
    "source" "record_source" NOT NULL,
    "sensitivity" "record_sensitivity" NOT NULL DEFAULT 'NORMAL',
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "doctor_id" UUID,
    "clinic_id" UUID,
    "appointment_id" UUID,
    "supersedes_id" UUID,
    "amendment_reason" TEXT,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medical_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnoses" (
    "record_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "icd10_code" TEXT,
    "clinical_status" "diagnosis_status" NOT NULL,
    "severity" TEXT,
    "onset_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "diagnoses_pkey" PRIMARY KEY ("record_id")
);

-- CreateTable
CREATE TABLE "lab_reports" (
    "record_id" UUID NOT NULL,
    "lab_name" TEXT,
    "collected_at" TIMESTAMPTZ(3),
    "reported_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lab_reports_pkey" PRIMARY KEY ("record_id")
);

-- CreateTable
CREATE TABLE "lab_results" (
    "id" UUID NOT NULL,
    "lab_report_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "test_name" TEXT NOT NULL,
    "test_code" TEXT,
    "value_numeric" DECIMAL(18,6),
    "value_text" TEXT,
    "unit" TEXT,
    "ref_low" DECIMAL(18,6),
    "ref_high" DECIMAL(18,6),
    "ref_text" TEXT,
    "flag" "lab_flag" NOT NULL,
    "confirmed_by_patient" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lab_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imaging_studies" (
    "record_id" UUID NOT NULL,
    "modality" "imaging_modality" NOT NULL,
    "body_part" TEXT,
    "study_uid" TEXT,
    "report_text" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "imaging_studies_pkey" PRIMARY KEY ("record_id")
);

-- CreateTable
CREATE TABLE "prescriptions" (
    "record_id" UUID NOT NULL,
    "prescriber_doctor_id" UUID NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "valid_until" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("record_id")
);

-- CreateTable
CREATE TABLE "prescription_items" (
    "id" UUID NOT NULL,
    "prescription_id" UUID NOT NULL,
    "drug_name" TEXT NOT NULL,
    "strength" TEXT,
    "form" TEXT,
    "dose" TEXT,
    "route" TEXT,
    "frequency" TEXT,
    "duration_days" INTEGER,
    "instructions" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "prescription_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergies" (
    "record_id" UUID NOT NULL,
    "allergen" TEXT NOT NULL,
    "category" "allergy_category" NOT NULL,
    "reaction" TEXT,
    "severity" "allergy_severity" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "allergies_pkey" PRIMARY KEY ("record_id")
);

-- CreateTable
CREATE TABLE "medications" (
    "record_id" UUID NOT NULL,
    "drug_name" TEXT NOT NULL,
    "dose" TEXT,
    "frequency" TEXT,
    "started_on" DATE,
    "stopped_on" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "prescription_item_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medications_pkey" PRIMARY KEY ("record_id")
);

-- CreateTable
CREATE TABLE "clinical_notes" (
    "record_id" UUID NOT NULL,
    "note_text" TEXT,
    "private_note_enc" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinical_notes_pkey" PRIMARY KEY ("record_id")
);

-- CreateTable
CREATE TABLE "amendment_requests" (
    "id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "amendment_status" NOT NULL DEFAULT 'OPEN',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "resulting_record_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "amendment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "patient_id" UUID,
    "clinic_id" UUID,
    "bucket" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "original_name" TEXT,
    "mime_type" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "purpose" "file_purpose" NOT NULL,
    "status" "file_status" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "record_files" (
    "record_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "record_files_pkey" PRIMARY KEY ("record_id","file_id")
);

-- CreateTable
CREATE TABLE "family_links" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "relative_patient_id" UUID NOT NULL,
    "relationship" "family_relationship" NOT NULL,
    "proxy_access" "proxy_access" NOT NULL DEFAULT 'NONE',
    "status" "link_status" NOT NULL DEFAULT 'PENDING',
    "invited_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "family_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_history_entries" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "relationship" "family_relationship" NOT NULL,
    "condition_name" TEXT NOT NULL,
    "icd10_code" TEXT,
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "family_history_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "medical_records_supersedes_id_key" ON "medical_records"("supersedes_id");

-- CreateIndex
CREATE INDEX "medical_records_patient_id_occurred_at_idx" ON "medical_records"("patient_id", "occurred_at");

-- CreateIndex
CREATE INDEX "medical_records_patient_id_scope_occurred_at_idx" ON "medical_records"("patient_id", "scope", "occurred_at");

-- CreateIndex
CREATE INDEX "medical_records_doctor_id_idx" ON "medical_records"("doctor_id");

-- CreateIndex
CREATE INDEX "medical_records_clinic_id_idx" ON "medical_records"("clinic_id");

-- CreateIndex
CREATE INDEX "medical_records_appointment_id_idx" ON "medical_records"("appointment_id");

-- CreateIndex
CREATE INDEX "medical_records_verified_by_id_idx" ON "medical_records"("verified_by_id");

-- CreateIndex
CREATE INDEX "medical_records_created_by_id_idx" ON "medical_records"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "medical_records_id_patient_id_key" ON "medical_records"("id", "patient_id");

-- CreateIndex
CREATE INDEX "lab_results_lab_report_id_idx" ON "lab_results"("lab_report_id");

-- CreateIndex
CREATE INDEX "lab_results_patient_id_test_code_idx" ON "lab_results"("patient_id", "test_code");

-- CreateIndex
CREATE INDEX "prescriptions_prescriber_doctor_id_idx" ON "prescriptions"("prescriber_doctor_id");

-- CreateIndex
CREATE INDEX "prescription_items_prescription_id_idx" ON "prescription_items"("prescription_id");

-- CreateIndex
CREATE INDEX "medications_prescription_item_id_idx" ON "medications"("prescription_item_id");

-- CreateIndex
CREATE INDEX "amendment_requests_record_id_idx" ON "amendment_requests"("record_id");

-- CreateIndex
CREATE INDEX "amendment_requests_patient_id_idx" ON "amendment_requests"("patient_id");

-- CreateIndex
CREATE INDEX "amendment_requests_requested_by_id_idx" ON "amendment_requests"("requested_by_id");

-- CreateIndex
CREATE INDEX "amendment_requests_reviewed_by_id_idx" ON "amendment_requests"("reviewed_by_id");

-- CreateIndex
CREATE INDEX "amendment_requests_resulting_record_id_idx" ON "amendment_requests"("resulting_record_id");

-- CreateIndex
CREATE INDEX "files_owner_user_id_idx" ON "files"("owner_user_id");

-- CreateIndex
CREATE INDEX "files_patient_id_idx" ON "files"("patient_id");

-- CreateIndex
CREATE INDEX "files_clinic_id_idx" ON "files"("clinic_id");

-- CreateIndex
CREATE UNIQUE INDEX "files_bucket_storage_key_key" ON "files"("bucket", "storage_key");

-- CreateIndex
CREATE INDEX "record_files_file_id_idx" ON "record_files"("file_id");

-- CreateIndex
CREATE INDEX "family_links_relative_patient_id_idx" ON "family_links"("relative_patient_id");

-- CreateIndex
CREATE INDEX "family_links_invited_by_id_idx" ON "family_links"("invited_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_links_patient_id_relative_patient_id_key" ON "family_links"("patient_id", "relative_patient_id");

-- CreateIndex
CREATE INDEX "family_history_entries_patient_id_idx" ON "family_history_entries"("patient_id");

-- CreateIndex
CREATE INDEX "family_history_entries_created_by_id_idx" ON "family_history_entries"("created_by_id");

-- AddForeignKey
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_license_file_id_fkey" FOREIGN KEY ("license_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_logo_file_id_fkey" FOREIGN KEY ("logo_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_supersedes_id_patient_id_fkey" FOREIGN KEY ("supersedes_id", "patient_id") REFERENCES "medical_records"("id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnoses" ADD CONSTRAINT "diagnoses_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_reports" ADD CONSTRAINT "lab_reports_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_lab_report_id_fkey" FOREIGN KEY ("lab_report_id") REFERENCES "lab_reports"("record_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_lab_report_id_patient_id_fkey" FOREIGN KEY ("lab_report_id", "patient_id") REFERENCES "medical_records"("id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imaging_studies" ADD CONSTRAINT "imaging_studies_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_prescriber_doctor_id_fkey" FOREIGN KEY ("prescriber_doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("record_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medications" ADD CONSTRAINT "medications_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medications" ADD CONSTRAINT "medications_prescription_item_id_fkey" FOREIGN KEY ("prescription_item_id") REFERENCES "prescription_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendment_requests" ADD CONSTRAINT "amendment_requests_record_id_patient_id_fkey" FOREIGN KEY ("record_id", "patient_id") REFERENCES "medical_records"("id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendment_requests" ADD CONSTRAINT "amendment_requests_resulting_record_id_patient_id_fkey" FOREIGN KEY ("resulting_record_id", "patient_id") REFERENCES "medical_records"("id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendment_requests" ADD CONSTRAINT "amendment_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendment_requests" ADD CONSTRAINT "amendment_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "amendment_requests" ADD CONSTRAINT "amendment_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_files" ADD CONSTRAINT "record_files_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_files" ADD CONSTRAINT "record_files_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_relative_patient_id_fkey" FOREIGN KEY ("relative_patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_history_entries" ADD CONSTRAINT "family_history_entries_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_history_entries" ADD CONSTRAINT "family_history_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Saved medical content never changes (raw SQL: Prisma has no triggers, DATA-11).
-- Refuses DELETE, and any UPDATE that changes a column not listed in the trigger's arguments.
-- A correction is a new medical_records row with supersedes_id (DATA-06), and hiding a record sets
-- deleted_at (DATA-05). New columns are protected automatically, because only the exceptions are listed.
CREATE FUNCTION "forbid_medical_content_change"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% rows are never deleted', TG_TABLE_NAME;
  END IF;
  IF to_jsonb(NEW) - TG_ARGV IS DISTINCT FROM to_jsonb(OLD) - TG_ARGV THEN
    RAISE EXCEPTION '% content never changes; add a corrected record instead', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END;
$$;

-- On the record itself, only its status, its verification and soft delete may change.
CREATE TRIGGER "medical_records_no_edit" BEFORE UPDATE OR DELETE ON "medical_records"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"(
    'status', 'verified_by_id', 'verified_at', 'deleted_at', 'updated_at');

-- The details of a record, such as a diagnosis or a lab value, never change at all.
CREATE TRIGGER "diagnoses_no_edit" BEFORE UPDATE OR DELETE ON "diagnoses"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "lab_reports_no_edit" BEFORE UPDATE OR DELETE ON "lab_reports"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "lab_results_no_edit" BEFORE UPDATE OR DELETE ON "lab_results"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "imaging_studies_no_edit" BEFORE UPDATE OR DELETE ON "imaging_studies"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "prescriptions_no_edit" BEFORE UPDATE OR DELETE ON "prescriptions"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "prescription_items_no_edit" BEFORE UPDATE OR DELETE ON "prescription_items"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "allergies_no_edit" BEFORE UPDATE OR DELETE ON "allergies"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "medications_no_edit" BEFORE UPDATE OR DELETE ON "medications"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "clinical_notes_no_edit" BEFORE UPDATE OR DELETE ON "clinical_notes"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');
CREATE TRIGGER "record_files_no_edit" BEFORE UPDATE OR DELETE ON "record_files"
  FOR EACH ROW EXECUTE FUNCTION "forbid_medical_content_change"('updated_at');

-- Rules between columns (raw SQL: Prisma has no CHECK constraints, DATA-11).
ALTER TABLE "medical_records"
  -- A correction always says why (DATA-06).
  ADD CONSTRAINT "medical_records_correction_needs_reason"
    CHECK ("supersedes_id" IS NULL OR "amendment_reason" IS NOT NULL),
  ADD CONSTRAINT "medical_records_not_own_correction" CHECK ("supersedes_id" <> "id"),
  -- Details of a restricted record go encrypted in details_enc, never in plain text (PRIV-02).
  ADD CONSTRAINT "medical_records_restricted_has_no_summary"
    CHECK ("sensitivity" <> 'RESTRICTED' OR "summary" IS NULL);

ALTER TABLE "files"
  ADD CONSTRAINT "files_size_not_negative" CHECK ("size_bytes" >= 0);

ALTER TABLE "family_links"
  ADD CONSTRAINT "family_links_two_people" CHECK ("patient_id" <> "relative_patient_id");

-- Row level security, on with no policies: only the app's own database user can read these tables.
ALTER TABLE "medical_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "diagnoses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lab_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lab_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "imaging_studies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "prescriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "prescription_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "allergies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "medications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinical_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "amendment_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "record_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_history_entries" ENABLE ROW LEVEL SECURITY;
