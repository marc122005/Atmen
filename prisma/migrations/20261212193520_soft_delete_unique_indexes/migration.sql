-- DropIndex
DROP INDEX "appointments_idempotency_key_key";

-- DropIndex
DROP INDEX "invoices_clinic_id_number_key";

-- DropIndex
DROP INDEX "medical_records_supersedes_id_key";

-- CreateIndex
CREATE INDEX "medical_records_supersedes_id_idx" ON "medical_records"("supersedes_id");

-- Unique for rows that are not deleted only (raw SQL: partial indexes, DATA-05 and DATA-11).
-- These replace the three dropped above, so a deleted row no longer blocks a new one.
CREATE UNIQUE INDEX "appointments_one_per_idempotency_key"
  ON "appointments" ("idempotency_key") WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "invoices_one_per_number"
  ON "invoices" ("clinic_id", "number") WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "medical_records_one_correction"
  ON "medical_records" ("supersedes_id") WHERE "deleted_at" IS NULL;
