-- Add contactId (nullable) and FK
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "contactId" TEXT;
CREATE INDEX IF NOT EXISTS "Appointment_tenantId_contactId_dateTime_idx" ON "Appointment"("tenantId", "contactId", "dateTime");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: set contactId from ContactLink where exists
UPDATE "Appointment" a
SET "contactId" = (SELECT cl."contactId" FROM "ContactLink" cl WHERE cl."tenantId" = a."tenantId" AND cl."userId" = a."clientUserId" LIMIT 1)
WHERE a."contactId" IS NULL AND EXISTS (SELECT 1 FROM "ContactLink" cl WHERE cl."tenantId" = a."tenantId" AND cl."userId" = a."clientUserId");

-- Backfill: for remaining rows, create Contact + ContactLink and set contactId
DO $$
DECLARE
  r RECORD;
  new_id TEXT;
BEGIN
  FOR r IN
    SELECT DISTINCT ON (a."tenantId", a."clientUserId") a."tenantId", a."clientUserId", u.name, u.email, u.phone
    FROM "Appointment" a
    JOIN "User" u ON u.id = a."clientUserId"
    WHERE a."contactId" IS NULL
  LOOP
    new_id := gen_random_uuid()::text;
    INSERT INTO "Contact" (id, "tenantId", name, email, "normalizedEmail", "phoneE164", source, stage, tags, "createdAt", "updatedAt")
    VALUES (
      new_id,
      r."tenantId",
      r.name,
      r.email,
      lower(trim(coalesce(r.email, ''))),
      CASE WHEN r.phone IS NOT NULL AND trim(r.phone) <> '' THEN CASE WHEN trim(r.phone) LIKE '+%' THEN trim(r.phone) ELSE '+' || regexp_replace(trim(r.phone), '\D', '', 'g') END ELSE NULL END,
      'app',
      'new',
      '{}',
      now(),
      now()
    );
    INSERT INTO "ContactLink" (id, "tenantId", "contactId", "userId", "linkedBy", "createdAt")
    VALUES (gen_random_uuid()::text, r."tenantId", new_id, r."clientUserId", 'BACKFILL', now())
    ON CONFLICT ("tenantId", "userId") DO NOTHING;
    UPDATE "Appointment" SET "contactId" = COALESCE((SELECT "contactId" FROM "ContactLink" WHERE "tenantId" = r."tenantId" AND "userId" = r."clientUserId" LIMIT 1), new_id) WHERE "tenantId" = r."tenantId" AND "clientUserId" = r."clientUserId" AND "contactId" IS NULL;
  END LOOP;
END $$;

-- Make contactId required and drop clientUserId
ALTER TABLE "Appointment" ALTER COLUMN "contactId" SET NOT NULL;
ALTER TABLE "Appointment" DROP CONSTRAINT IF EXISTS "Appointment_clientUserId_fkey";
DROP INDEX IF EXISTS "Appointment_tenantId_clientUserId_dateTime_idx";
ALTER TABLE "Appointment" DROP COLUMN "clientUserId";
