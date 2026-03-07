-- CreateEnum
CREATE TYPE "ContactSource" AS ENUM ('whatsapp', 'manual', 'import', 'app');

-- CreateEnum
CREATE TYPE "ContactStage" AS ENUM ('new', 'engaged', 'customer', 'loyal', 'inactive');

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "normalizedEmail" TEXT,
    "phoneE164" TEXT,
    "phoneHash" TEXT,
    "avatarUrl" TEXT,
    "source" "ContactSource" NOT NULL DEFAULT 'manual',
    "stage" "ContactStage" NOT NULL DEFAULT 'new',
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "lastInboundAt" TIMESTAMP(3),
    "lastOutboundAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactLink" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "linkedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactLink_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "contactId" TEXT;

-- Backfill: normalize WhatsApp clientIdentifier digits -> +E164 (best-effort)
-- Only updates when clientIdentifier is strictly digits and the +version doesn't already exist for that tenant.
UPDATE "Conversation" c
SET "clientIdentifier" = ('+' || c."clientIdentifier")
WHERE c."clientIdentifier" ~ '^[0-9]{10,15}$'
  AND NOT EXISTS (
      SELECT 1
      FROM "Conversation" c2
      WHERE c2."tenantId" = c."tenantId"
        AND c2."clientIdentifier" = ('+' || c."clientIdentifier")
  );

-- CreateIndex
CREATE INDEX "Contact_tenantId_idx" ON "Contact"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_tenantId_phoneE164_key" ON "Contact"("tenantId", "phoneE164");

-- CreateIndex
CREATE INDEX "Contact_tenantId_normalizedEmail_idx" ON "Contact"("tenantId", "normalizedEmail");

-- CreateIndex
CREATE UNIQUE INDEX "ContactLink_tenantId_contactId_key" ON "ContactLink"("tenantId", "contactId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactLink_tenantId_userId_key" ON "ContactLink"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "ContactLink_userId_idx" ON "ContactLink"("userId");

-- CreateIndex
CREATE INDEX "Conversation_tenantId_contactId_idx" ON "Conversation"("tenantId", "contactId");

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactLink" ADD CONSTRAINT "ContactLink_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactLink" ADD CONSTRAINT "ContactLink_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactLink" ADD CONSTRAINT "ContactLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

