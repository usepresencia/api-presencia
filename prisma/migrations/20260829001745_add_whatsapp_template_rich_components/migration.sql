-- AlterTable
ALTER TABLE "WhatsAppTemplate" ADD COLUMN     "buttons" JSONB,
ADD COLUMN     "footerText" TEXT,
ADD COLUMN     "headerFormat" TEXT,
ADD COLUMN     "headerMediaHandle" TEXT,
ADD COLUMN     "headerText" TEXT;
