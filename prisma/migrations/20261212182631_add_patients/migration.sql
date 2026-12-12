-- CreateEnum
CREATE TYPE "sex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "blood_type" AS ENUM ('A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG');

-- CreateEnum
CREATE TYPE "governorate" AS ENUM ('CAIRO', 'GIZA', 'ALEXANDRIA', 'QALYUBIA', 'DAKAHLIA', 'SHARQIA', 'GHARBIA', 'MONUFIA', 'BEHEIRA', 'KAFR_EL_SHEIKH', 'DAMIETTA', 'PORT_SAID', 'ISMAILIA', 'SUEZ', 'NORTH_SINAI', 'SOUTH_SINAI', 'FAYOUM', 'BENI_SUEF', 'MINYA', 'ASYUT', 'SOHAG', 'QENA', 'LUXOR', 'ASWAN', 'RED_SEA', 'NEW_VALLEY', 'MATROUH');

-- CreateEnum
CREATE TYPE "verification_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "verification_subject" AS ENUM ('DOCTOR', 'CLINIC');

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "mrn" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "national_id_enc" TEXT,
    "national_id_hash" TEXT,
    "phone_enc" TEXT,
    "phone_hash" TEXT,
    "date_of_birth" DATE NOT NULL,
    "sex" "sex" NOT NULL,
    "blood_type" "blood_type",
    "governorate" "governorate",
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctors" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "license_number" TEXT NOT NULL,
    "title" TEXT,
    "bio_ar" TEXT,
    "bio_en" TEXT,
    "years_experience" INTEGER,
    "fee_in_clinic_piasters" INTEGER,
    "fee_telehealth_piasters" INTEGER,
    "verification_status" "verification_status" NOT NULL DEFAULT 'PENDING',
    "verified_at" TIMESTAMPTZ(3),
    "verified_by_id" UUID,
    "rating_avg" DECIMAL(3,2) NOT NULL DEFAULT 0,
    "rating_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "doctors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "specialties" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "specialties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_specialties" (
    "doctor_id" UUID NOT NULL,
    "specialty_id" UUID NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "doctor_specialties_pkey" PRIMARY KEY ("doctor_id","specialty_id")
);

-- CreateTable
CREATE TABLE "areas" (
    "id" UUID NOT NULL,
    "governorate" "governorate" NOT NULL,
    "slug" TEXT NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_requests" (
    "id" UUID NOT NULL,
    "subject_type" "verification_subject" NOT NULL,
    "doctor_id" UUID,
    "clinic_id" UUID,
    "license_file_id" UUID NOT NULL,
    "status" "verification_status" NOT NULL DEFAULT 'PENDING',
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "verification_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "patients_user_id_key" ON "patients"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "patients_mrn_key" ON "patients"("mrn");

-- CreateIndex
CREATE UNIQUE INDEX "patients_national_id_hash_key" ON "patients"("national_id_hash");

-- CreateIndex
CREATE INDEX "patients_phone_hash_idx" ON "patients"("phone_hash");

-- CreateIndex
CREATE INDEX "patients_created_by_id_idx" ON "patients"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctors_user_id_key" ON "doctors"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctors_license_number_key" ON "doctors"("license_number");

-- CreateIndex
CREATE INDEX "doctors_verified_by_id_idx" ON "doctors"("verified_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "specialties_slug_key" ON "specialties"("slug");

-- CreateIndex
CREATE INDEX "doctor_specialties_specialty_id_idx" ON "doctor_specialties"("specialty_id");

-- CreateIndex
CREATE UNIQUE INDEX "areas_governorate_slug_key" ON "areas"("governorate", "slug");

-- CreateIndex
CREATE INDEX "verification_requests_status_submitted_at_idx" ON "verification_requests"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "verification_requests_doctor_id_idx" ON "verification_requests"("doctor_id");

-- CreateIndex
CREATE INDEX "verification_requests_clinic_id_idx" ON "verification_requests"("clinic_id");

-- CreateIndex
CREATE INDEX "verification_requests_license_file_id_idx" ON "verification_requests"("license_file_id");

-- CreateIndex
CREATE INDEX "verification_requests_reviewed_by_id_idx" ON "verification_requests"("reviewed_by_id");

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_specialties" ADD CONSTRAINT "doctor_specialties_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_specialties" ADD CONSTRAINT "doctor_specialties_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "specialties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules between columns (raw SQL: Prisma has no CHECK constraints, DATA-11).
-- Money is never negative, and the average of 1 to 5 star reviews is 0 (no reviews yet) to 5.
ALTER TABLE "doctors"
  ADD CONSTRAINT "doctors_fees_not_negative"
    CHECK ("fee_in_clinic_piasters" >= 0 AND "fee_telehealth_piasters" >= 0),
  ADD CONSTRAINT "doctors_rating_in_range"
    CHECK ("rating_avg" BETWEEN 0 AND 5 AND "rating_count" >= 0);

-- A request is about exactly one doctor or one clinic, and says which.
ALTER TABLE "verification_requests"
  ADD CONSTRAINT "verification_requests_one_subject" CHECK (
    ("subject_type" = 'DOCTOR' AND "doctor_id" IS NOT NULL AND "clinic_id" IS NULL)
    OR ("subject_type" = 'CLINIC' AND "clinic_id" IS NOT NULL AND "doctor_id" IS NULL)
  );

-- Row level security, on with no policies: only the app's own database user can read these tables.
ALTER TABLE "patients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "doctors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "specialties" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "doctor_specialties" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "areas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "verification_requests" ENABLE ROW LEVEL SECURITY;
