-- CreateTable
CREATE TABLE "AutomationActivityEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "professionalProfileId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "channel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomationActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AutomationActivityEvent_tenantId_idx" ON "AutomationActivityEvent"("tenantId");

-- CreateIndex
CREATE INDEX "AutomationActivityEvent_tenantId_professionalProfileId_idx" ON "AutomationActivityEvent"("tenantId", "professionalProfileId");

-- CreateIndex
CREATE INDEX "AutomationActivityEvent_occurredAt_idx" ON "AutomationActivityEvent"("occurredAt");

-- AddForeignKey
ALTER TABLE "AutomationActivityEvent" ADD CONSTRAINT "AutomationActivityEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationActivityEvent" ADD CONSTRAINT "AutomationActivityEvent_professionalProfileId_fkey" FOREIGN KEY ("professionalProfileId") REFERENCES "ProfessionalProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
