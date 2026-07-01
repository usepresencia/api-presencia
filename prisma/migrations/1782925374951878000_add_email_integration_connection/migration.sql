-- CreateTable
CREATE TABLE "EmailIntegrationConnection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "professionalProfileId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessToken" TEXT,
    "accessTokenExpiresAt" DATETIME,
    "gmailPubSubTopic" TEXT,
    "gmailHistoryId" TEXT,
    "graphSubscriptionId" TEXT,
    "graphSubscriptionExp" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EmailIntegrationConnection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE,
    CONSTRAINT "EmailIntegrationConnection_professionalProfileId_fkey" FOREIGN KEY ("professionalProfileId") REFERENCES "ProfessionalProfile" ("id") ON DELETE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailIntegrationConnection_professionalProfileId_provider_key" ON "EmailIntegrationConnection"("professionalProfileId", "provider");

-- CreateIndex
CREATE INDEX "EmailIntegrationConnection_tenantId_professionalProfileId_idx" ON "EmailIntegrationConnection"("tenantId", "professionalProfileId");
