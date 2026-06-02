-- CreateTable
CREATE TABLE "TenantPresenciaPolicy" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "businessContext" TEXT NOT NULL,
    "personality" TEXT,
    "escalationAdminPhone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantPresenciaPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantOperationalPolicy" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "maxAdvanceBookingDays" INTEGER NOT NULL DEFAULT 90,
    "minAdvanceBookingDays" INTEGER NOT NULL DEFAULT 1,
    "allowReschedule" BOOLEAN NOT NULL DEFAULT true,
    "maxReschedules" INTEGER NOT NULL DEFAULT 3,
    "rescheduleDeadlineHours" INTEGER NOT NULL DEFAULT 24,
    "allowCancellation" BOOLEAN NOT NULL DEFAULT true,
    "cancellationDeadlineHours" INTEGER NOT NULL DEFAULT 24,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantOperationalPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantContentPolicy" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "canTalkAboutPricing" BOOLEAN NOT NULL DEFAULT true,
    "canTalkAboutPromo" BOOLEAN NOT NULL DEFAULT true,
    "canTalkAboutAvailability" BOOLEAN NOT NULL DEFAULT true,
    "forbiddenTopics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantContentPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantEscalationPolicy" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "escalateOnLegalThreat" BOOLEAN NOT NULL DEFAULT true,
    "abusiveLanguageThreshold" INTEGER NOT NULL DEFAULT 3,
    "offTopicThreshold" INTEGER NOT NULL DEFAULT 3,
    "toolErrorThreshold" INTEGER NOT NULL DEFAULT 4,
    "frustratedHighThreshold" INTEGER NOT NULL DEFAULT 2,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantEscalationPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantPresenciaPolicy_tenantId_key" ON "TenantPresenciaPolicy"("tenantId");

-- CreateIndex
CREATE INDEX "TenantPresenciaPolicy_tenantId_idx" ON "TenantPresenciaPolicy"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantOperationalPolicy_policyId_key" ON "TenantOperationalPolicy"("policyId");

-- CreateIndex
CREATE INDEX "TenantOperationalPolicy_policyId_idx" ON "TenantOperationalPolicy"("policyId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantContentPolicy_policyId_key" ON "TenantContentPolicy"("policyId");

-- CreateIndex
CREATE INDEX "TenantContentPolicy_policyId_idx" ON "TenantContentPolicy"("policyId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantEscalationPolicy_policyId_key" ON "TenantEscalationPolicy"("policyId");

-- CreateIndex
CREATE INDEX "TenantEscalationPolicy_policyId_idx" ON "TenantEscalationPolicy"("policyId");

-- AddForeignKey
ALTER TABLE "TenantPresenciaPolicy" ADD CONSTRAINT "TenantPresenciaPolicy_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantOperationalPolicy" ADD CONSTRAINT "TenantOperationalPolicy_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "TenantPresenciaPolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantContentPolicy" ADD CONSTRAINT "TenantContentPolicy_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "TenantPresenciaPolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantEscalationPolicy" ADD CONSTRAINT "TenantEscalationPolicy_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "TenantPresenciaPolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
