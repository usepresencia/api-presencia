-- CreateEnum
CREATE TYPE "WhatsAppConnectionMode" AS ENUM ('coexistence', 'cloud_api', 'unknown');

-- CreateEnum
CREATE TYPE "WhatsAppProvider" AS ENUM ('meta_cloud');

-- AlterTable
ALTER TABLE "WhatsAppConnection" ADD COLUMN     "canReceive" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "canSendBusinessInitiated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "detectedMode" "WhatsAppConnectionMode" NOT NULL DEFAULT 'unknown',
ADD COLUMN     "healthBlockers" JSONB,
ADD COLUMN     "lastHealthCheckAt" TIMESTAMP(3),
ADD COLUMN     "provider" "WhatsAppProvider" NOT NULL DEFAULT 'meta_cloud',
ADD COLUMN     "twoStepPin" TEXT;
