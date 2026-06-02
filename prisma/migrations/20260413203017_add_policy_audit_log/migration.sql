/*
  Warnings:

  - You are about to drop the column `clearedAt` on the `ConversationState` table. All the data in the column will be lost.
  - You are about to drop the column `escalationReason` on the `ConversationState` table. All the data in the column will be lost.
  - You are about to drop the column `failedAttempts` on the `ConversationState` table. All the data in the column will be lost.
  - You are about to drop the column `lastToolsUsed` on the `ConversationState` table. All the data in the column will be lost.

*/
-- AlterEnum
ALTER TYPE "DomainEventType" ADD VALUE 'ESCALATION_TRIGGERED';

-- DropIndex
DROP INDEX "ConversationState_tenantId_clearedAt_idx";

-- AlterTable
ALTER TABLE "AssistantProfile" ADD COLUMN     "languages" TEXT[] DEFAULT ARRAY['pt-BR']::TEXT[],
ADD COLUMN     "specialization" TEXT,
ADD COLUMN     "timezone" TEXT;

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "presenciaEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "ConversationState" DROP COLUMN "clearedAt",
DROP COLUMN "escalationReason",
DROP COLUMN "failedAttempts",
DROP COLUMN "lastToolsUsed";

-- CreateTable
CREATE TABLE "PolicyAuditLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "entity" TEXT NOT NULL,
    "beforeData" JSONB NOT NULL,
    "afterData" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PolicyAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EscalationLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "adminName" TEXT,
    "reason" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "context" JSONB,
    "notificationSentAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscalationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PolicyAuditLog_tenantId_createdAt_idx" ON "PolicyAuditLog"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "EscalationLog_tenantId_createdAt_idx" ON "EscalationLog"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "EscalationLog_tenantId_reason_idx" ON "EscalationLog"("tenantId", "reason");

-- CreateIndex
CREATE INDEX "EscalationLog_conversationId_idx" ON "EscalationLog"("conversationId");

-- AddForeignKey
ALTER TABLE "PolicyAuditLog" ADD CONSTRAINT "PolicyAuditLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyAuditLog" ADD CONSTRAINT "PolicyAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EscalationLog" ADD CONSTRAINT "EscalationLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
