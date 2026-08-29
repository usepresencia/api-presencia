-- AlterEnum
ALTER TYPE "WhatsAppProvider" ADD VALUE 'evolution';

-- AlterTable
ALTER TABLE "WhatsAppConnection" ADD COLUMN     "evolutionInstanceName" TEXT;
