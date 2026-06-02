-- CreateEnum
CREATE TYPE "FacebookDeletionStatus" AS ENUM ('pending', 'completed');

-- AlterTable
ALTER TABLE "WhatsAppConnection" ADD COLUMN     "facebookUserId" TEXT;

-- CreateTable
CREATE TABLE "FacebookDataDeletionRequest" (
    "id" TEXT NOT NULL,
    "facebookUserId" TEXT NOT NULL,
    "confirmationCode" TEXT NOT NULL,
    "status" "FacebookDeletionStatus" NOT NULL DEFAULT 'pending',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "FacebookDataDeletionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FacebookDataDeletionRequest_confirmationCode_key" ON "FacebookDataDeletionRequest"("confirmationCode");

-- CreateIndex
CREATE INDEX "FacebookDataDeletionRequest_facebookUserId_idx" ON "FacebookDataDeletionRequest"("facebookUserId");

-- CreateIndex
CREATE INDEX "FacebookDataDeletionRequest_confirmationCode_idx" ON "FacebookDataDeletionRequest"("confirmationCode");

-- CreateIndex
CREATE INDEX "WhatsAppConnection_facebookUserId_idx" ON "WhatsAppConnection"("facebookUserId");

-- AddForeignKey
ALTER TABLE "TriggerTask" ADD CONSTRAINT "TriggerTask_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriggerTask" ADD CONSTRAINT "TriggerTask_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriggerTask" ADD CONSTRAINT "TriggerTask_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriggerTask" ADD CONSTRAINT "TriggerTask_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
