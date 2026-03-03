-- CreateTable
CREATE TABLE "AssistantProfile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "personaBackground" TEXT NOT NULL,
    "speakingStyle" TEXT NOT NULL,
    "principles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "avoid" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "intentModes" JSONB NOT NULL DEFAULT '{}',
    "toneAdjustmentsByIntent" JSONB NOT NULL DEFAULT '{}',
    "salesStrategy" TEXT,
    "linguisticTraits" JSONB,
    "tone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantProfile_tenantId_idx" ON "AssistantProfile"("tenantId");

-- CreateIndex
CREATE INDEX "AssistantProfile_tenantId_isDefault_idx" ON "AssistantProfile"("tenantId", "isDefault");

-- AddForeignKey
ALTER TABLE "AssistantProfile" ADD CONSTRAINT "AssistantProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
