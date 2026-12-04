-- AlterTable
ALTER TABLE "users" ADD COLUMN     "facility_id" TEXT;

-- CreateIndex
CREATE INDEX "users_facility_id_idx" ON "users"("facility_id");
