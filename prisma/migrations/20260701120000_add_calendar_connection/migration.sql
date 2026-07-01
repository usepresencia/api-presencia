-- CreateTable CalendarConnection
CREATE TABLE "CalendarConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "professionalProfileId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "providerUserId" TEXT,
    "calendarId" TEXT,
    "watchChannelId" TEXT,
    "watchResourceId" TEXT,
    "watchSubscriptionId" TEXT,
    "watchExpiration" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CalendarConnection_pkey" PRIMARY KEY ("id")
);

-- MigrateData from GoogleCalendarConnection (guard: only if source table exists)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'GoogleCalendarConnection'
    ) THEN
        INSERT INTO "CalendarConnection"
            ("id", "tenantId", "professionalProfileId", "provider",
             "refreshToken", "accessToken", "accessTokenExpiresAt",
             "providerUserId", "calendarId",
             "watchChannelId", "watchResourceId", "watchSubscriptionId", "watchExpiration",
             "createdAt", "updatedAt")
        SELECT
            "id", "tenantId", "professionalProfileId", 'google',
            "refreshToken", "accessToken", "accessTokenExpiresAt",
            "googleUserId", "calendarId",
            "watchChannelId", "watchResourceId", NULL, "watchExpiration",
            "createdAt", "updatedAt"
        FROM "GoogleCalendarConnection";
    END IF;
END $$;

-- DropTable
DROP TABLE IF EXISTS "GoogleCalendarConnection";

-- CreateUniqueIndex
CREATE UNIQUE INDEX "CalendarConnection_professionalProfileId_provider_key"
    ON "CalendarConnection"("professionalProfileId", "provider");

-- CreateIndex
CREATE INDEX "CalendarConnection_tenantId_professionalProfileId_idx"
    ON "CalendarConnection"("tenantId", "professionalProfileId");

-- AddForeignKey
ALTER TABLE "CalendarConnection" ADD CONSTRAINT "CalendarConnection_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarConnection" ADD CONSTRAINT "CalendarConnection_professionalProfileId_fkey"
    FOREIGN KEY ("professionalProfileId") REFERENCES "ProfessionalProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
