-- CreateTable
CREATE TABLE "EmailIntegrationConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "professionalProfileId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "gmailPubSubTopic" TEXT,
    "gmailHistoryId" TEXT,
    "graphSubscriptionId" TEXT,
    "graphSubscriptionExp" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailIntegrationConnection_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "EmailIntegrationConnection" ADD CONSTRAINT "EmailIntegrationConnection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailIntegrationConnection" ADD CONSTRAINT "EmailIntegrationConnection_professionalProfileId_fkey" FOREIGN KEY ("professionalProfileId") REFERENCES "ProfessionalProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateUniqueIndex
CREATE UNIQUE INDEX "EmailIntegrationConnection_professionalProfileId_provider_key" ON "EmailIntegrationConnection"("professionalProfileId", "provider");

-- CreateIndex
CREATE INDEX "EmailIntegrationConnection_tenantId_professionalProfileId_idx" ON "EmailIntegrationConnection"("tenantId", "professionalProfileId");
