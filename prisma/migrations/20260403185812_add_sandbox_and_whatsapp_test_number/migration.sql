-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "isSandbox" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WhatsAppTestNumber" (
    "id" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppTestNumber_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppTestNumber_phoneNumber_key" ON "WhatsAppTestNumber"("phoneNumber");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppTestNumber_phoneNumberId_key" ON "WhatsAppTestNumber"("phoneNumberId");
