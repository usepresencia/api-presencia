-- CreateTable
CREATE TABLE "WhatsAppTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "category" TEXT,
    "bodyText" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WhatsAppTemplate_wabaId_idx" ON "WhatsAppTemplate"("wabaId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppTemplate_name_language_wabaId_key" ON "WhatsAppTemplate"("name", "language", "wabaId");
