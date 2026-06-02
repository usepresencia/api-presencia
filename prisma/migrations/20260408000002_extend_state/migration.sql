-- AlterTable
ALTER TABLE "ConversationState" ADD COLUMN "lastToolsUsed" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "failedAttempts" JSONB DEFAULT '[]'::JSONB,
ADD COLUMN "escalationReason" TEXT,
ADD COLUMN "clearedAt" TIMESTAMP(3);

-- Add index for better query performance
CREATE INDEX "ConversationState_tenantId_clearedAt_idx" ON "ConversationState"("tenantId", "clearedAt");
