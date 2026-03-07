-- CreateEnum
CREATE TYPE "WhatsAppConnectionType" AS ENUM ('coex', 'embedded_signup');

-- CreateEnum
CREATE TYPE "WhatsAppConnectionStatus" AS ENUM ('pending_verification', 'connected', 'disconnected', 'error');

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "channel" "MessageChannel" NOT NULL DEFAULT 'app';

-- CreateTable
CREATE TABLE "WhatsAppConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "whatsAppBusinessAccountId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "connectionType" "WhatsAppConnectionType" NOT NULL DEFAULT 'embedded_signup',
    "phoneNumberMasked" TEXT,
    "displayName" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" "WhatsAppConnectionStatus" NOT NULL DEFAULT 'pending_verification',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppConnection_tenantId_phoneNumberId_key" ON "WhatsAppConnection"("tenantId", "phoneNumberId");

-- CreateIndex
CREATE INDEX "WhatsAppConnection_tenantId_idx" ON "WhatsAppConnection"("tenantId");

-- CreateIndex
CREATE INDEX "WhatsAppConnection_tenantId_isDefault_idx" ON "WhatsAppConnection"("tenantId", "isDefault");

-- CreateIndex
CREATE INDEX "WhatsAppConnection_phoneNumberId_idx" ON "WhatsAppConnection"("phoneNumberId");

-- AddForeignKey
ALTER TABLE "WhatsAppConnection" ADD CONSTRAINT "WhatsAppConnection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
