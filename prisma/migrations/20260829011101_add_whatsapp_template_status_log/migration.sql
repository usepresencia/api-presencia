-- CreateTable
CREATE TABLE "WhatsAppTemplateStatusLog" (
    "id" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "statusChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppTemplateStatusLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WhatsAppTemplateStatusLog_wabaId_idx" ON "WhatsAppTemplateStatusLog"("wabaId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppTemplateStatusLog_wabaId_name_language_key" ON "WhatsAppTemplateStatusLog"("wabaId", "name", "language");
