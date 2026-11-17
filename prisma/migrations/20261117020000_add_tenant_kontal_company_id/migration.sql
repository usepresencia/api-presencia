-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN "kontalCompanyId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_kontalCompanyId_key" ON "Tenant"("kontalCompanyId");
