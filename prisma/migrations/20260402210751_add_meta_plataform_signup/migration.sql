/*
  Warnings:

  - The values [embedded_signup] on the enum `WhatsAppConnectionType` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "WhatsAppConnectionType_new" AS ENUM ('coex', 'platform_exclusive');
ALTER TABLE "public"."WhatsAppConnection" ALTER COLUMN "connectionType" DROP DEFAULT;
ALTER TABLE "WhatsAppConnection" ALTER COLUMN "connectionType" TYPE "WhatsAppConnectionType_new" USING ("connectionType"::text::"WhatsAppConnectionType_new");
ALTER TYPE "WhatsAppConnectionType" RENAME TO "WhatsAppConnectionType_old";
ALTER TYPE "WhatsAppConnectionType_new" RENAME TO "WhatsAppConnectionType";
DROP TYPE "public"."WhatsAppConnectionType_old";
ALTER TABLE "WhatsAppConnection" ALTER COLUMN "connectionType" SET DEFAULT 'coex';
COMMIT;

-- AlterTable
ALTER TABLE "WhatsAppConnection" ALTER COLUMN "accessToken" DROP NOT NULL,
ALTER COLUMN "connectionType" SET DEFAULT 'coex';
