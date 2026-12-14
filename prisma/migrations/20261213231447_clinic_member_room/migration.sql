-- AlterTable
ALTER TABLE "clinic_members" ADD COLUMN     "default_room_id" UUID;

-- CreateIndex
CREATE INDEX "clinic_members_default_branch_id_default_room_id_idx" ON "clinic_members"("default_branch_id", "default_room_id");

-- AddForeignKey
ALTER TABLE "clinic_members" ADD CONSTRAINT "clinic_members_default_branch_id_default_room_id_fkey" FOREIGN KEY ("default_branch_id", "default_room_id") REFERENCES "rooms"("branch_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
