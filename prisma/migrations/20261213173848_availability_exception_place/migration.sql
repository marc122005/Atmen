-- AlterTable
ALTER TABLE "availability_exceptions" ADD COLUMN     "branch_id" UUID,
ADD COLUMN     "clinic_id" UUID,
ADD COLUMN     "visit_type" "visit_type";

-- CreateIndex
CREATE INDEX "availability_exceptions_clinic_id_branch_id_idx" ON "availability_exceptions"("clinic_id", "branch_id");

-- AddForeignKey
ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_clinic_id_branch_id_fkey" FOREIGN KEY ("clinic_id", "branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Extra hours say what can be booked and where, so a patient never goes to the wrong branch. Days off have
-- no place (raw SQL: Prisma has no CHECK constraints).
ALTER TABLE "availability_exceptions"
  ADD CONSTRAINT "availability_exceptions_extra_hours_type"
    CHECK (("type" = 'EXTRA_HOURS') = ("visit_type" IS NOT NULL)),
  ADD CONSTRAINT "availability_exceptions_in_clinic_needs_branch"
    CHECK ("visit_type" <> 'IN_CLINIC' OR "branch_id" IS NOT NULL),
  ADD CONSTRAINT "availability_exceptions_branch_needs_clinic"
    CHECK ("branch_id" IS NULL OR "clinic_id" IS NOT NULL);
