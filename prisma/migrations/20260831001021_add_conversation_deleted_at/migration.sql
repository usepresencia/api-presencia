-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Conversation_tenantId_deletedAt_idx" ON "Conversation"("tenantId", "deletedAt");
