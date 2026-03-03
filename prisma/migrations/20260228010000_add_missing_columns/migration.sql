-- Appointment: add recurrenceRule and recurrenceGroupId
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "recurrenceRule" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "recurrenceGroupId" TEXT;
CREATE INDEX IF NOT EXISTS "Appointment_tenantId_recurrenceGroupId_idx" ON "Appointment"("tenantId", "recurrenceGroupId");

-- Review: add contactId (nullable first, then backfill, then make required)
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS "contactId" TEXT;

-- Backfill Review.contactId from Appointment.contactId
UPDATE "Review" r
SET "contactId" = (
  SELECT a."contactId" FROM "Appointment" a WHERE a.id = r."appointmentId" LIMIT 1
)
WHERE r."contactId" IS NULL;

-- For any reviews that still have null contactId (orphaned), create a placeholder
-- by using the first contact in the tenant
UPDATE "Review" r
SET "contactId" = (
  SELECT c.id FROM "Contact" c WHERE c."tenantId" = r."tenantId" LIMIT 1
)
WHERE r."contactId" IS NULL;

-- Make contactId required (only if all rows are backfilled)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Review" WHERE "contactId" IS NULL) THEN
    ALTER TABLE "Review" ALTER COLUMN "contactId" SET NOT NULL;
  END IF;
END $$;

-- Add FK and index for Review.contactId
ALTER TABLE "Review" ADD CONSTRAINT "Review_contactId_fkey"
  FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "Review_tenantId_contactId_createdAt_idx"
  ON "Review"("tenantId", "contactId", "createdAt");

-- Review: make userId optional (was NOT NULL in init migration, schema says String?)
ALTER TABLE "Review" ALTER COLUMN "userId" DROP NOT NULL;
