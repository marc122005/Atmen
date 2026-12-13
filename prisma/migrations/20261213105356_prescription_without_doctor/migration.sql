-- Patients can add a prescription from a doctor who is not on Atmen.
-- AlterTable
ALTER TABLE "prescriptions" ALTER COLUMN "prescriber_doctor_id" DROP NOT NULL;
