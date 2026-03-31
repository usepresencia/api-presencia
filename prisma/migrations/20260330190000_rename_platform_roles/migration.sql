-- Migration: rename_platform_roles
-- Renames PlatformRole enum values from SUPPORT/ADMIN to INTERNAL_SUPPORT/INTERNAL_ADMIN,
-- and adds INTERNAL_BILLING.
--
-- NOTE: ALTER TYPE ... ADD VALUE cannot be used in the same transaction as code that
-- references the new value (PostgreSQL error 55P04). Instead we go straight to the
-- recreate-type pattern: rename old → migrate data via text cast → create clean new type.

-- Step 1: Rename old type out of the way
ALTER TYPE "PlatformRole" RENAME TO "PlatformRole_old";

-- Step 2: Create the clean new type
CREATE TYPE "PlatformRole" AS ENUM ('INTERNAL_ADMIN', 'INTERNAL_SUPPORT', 'INTERNAL_BILLING');

-- Step 3: Alter the column to use the new type, casting through text and remapping old values
ALTER TABLE "PlatformAccess"
  ALTER COLUMN role TYPE "PlatformRole"
  USING (
    CASE role::text
      WHEN 'ADMIN'    THEN 'INTERNAL_ADMIN'
      WHEN 'SUPPORT'  THEN 'INTERNAL_SUPPORT'
      ELSE role::text
    END
  )::"PlatformRole";

-- Step 4: Drop the old type
DROP TYPE "PlatformRole_old";
