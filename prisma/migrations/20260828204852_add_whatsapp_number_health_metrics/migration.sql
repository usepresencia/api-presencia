-- AlterTable
ALTER TABLE "WhatsAppConnection" ADD COLUMN     "businessVerificationStatus" TEXT,
ADD COLUMN     "conversationsUsedToday" INTEGER,
ADD COLUMN     "messagingLimitTier" TEXT,
ADD COLUMN     "qualityRating" TEXT,
ADD COLUMN     "usageCheckedAt" TIMESTAMP(3);
