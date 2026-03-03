-- Drop redundant indexes (columns already have @unique which creates unique index)
DROP INDEX IF EXISTS "User_firebaseUid_idx";
DROP INDEX IF EXISTS "User_email_idx";
DROP INDEX IF EXISTS "Tenant_slug_idx";

-- Address: remove User relation and make Address belong only to ProfessionalProfile
ALTER TABLE "Address" DROP CONSTRAINT IF EXISTS "Address_userId_fkey";
DROP INDEX IF EXISTS "Address_userId_idx";

-- Remove rows that have no professionalProfileId (optional: migrate data first if needed)
DELETE FROM "Address" WHERE "professionalProfileId" IS NULL;

ALTER TABLE "Address" ALTER COLUMN "professionalProfileId" SET NOT NULL;
ALTER TABLE "Address" DROP COLUMN "userId";
