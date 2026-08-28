-- CreateTable
CREATE TABLE "WhatsAppHealthSnapshot" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "qualityRating" TEXT,
    "messagingLimitTier" TEXT,
    "conversationsUsedToday" INTEGER,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppHealthSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WhatsAppHealthSnapshot_connectionId_capturedAt_idx" ON "WhatsAppHealthSnapshot"("connectionId", "capturedAt");

-- AddForeignKey
ALTER TABLE "WhatsAppHealthSnapshot" ADD CONSTRAINT "WhatsAppHealthSnapshot_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "WhatsAppConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
