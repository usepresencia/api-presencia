/*
  Warnings:

  - You are about to drop the `Payment` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Subscription` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[firestoreWorkspaceId]` on the table `Tenant` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DomainEventType" ADD VALUE 'FLOW_COMPLETED';
ALTER TYPE "DomainEventType" ADD VALUE 'FLOW_ABANDONED';
ALTER TYPE "DomainEventType" ADD VALUE 'TRIGGER_CANCELLED';
ALTER TYPE "DomainEventType" ADD VALUE 'TRIGGER_SKIPPED';
ALTER TYPE "DomainEventType" ADD VALUE 'TRIGGER_SUPPRESSED';
ALTER TYPE "DomainEventType" ADD VALUE 'TRIGGER_EXPIRED';

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_subscriptionId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_tenantId_fkey";

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "firestoreWorkspaceId" TEXT;

-- DropTable
DROP TABLE "Payment";

-- DropTable
DROP TABLE "Subscription";

-- DropEnum
DROP TYPE "BillingProvider";

-- DropEnum
DROP TYPE "PaymentStatus";

-- DropEnum
DROP TYPE "SubscriptionStatus";

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_firestoreWorkspaceId_key" ON "Tenant"("firestoreWorkspaceId");
