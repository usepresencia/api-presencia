-- CreateTable GoogleCalendarConnection
CREATE TABLE "GoogleCalendarConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "professionalProfileId" TEXT NOT NULL,
    "googleUserId" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "calendarId" TEXT NOT NULL,
    "watchChannelId" TEXT,
    "watchResourceId" TEXT,
    "watchExpiration" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GoogleCalendarConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable CalendarBlock
CREATE TABLE "CalendarBlock" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "professionalProfileId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "start" TIMESTAMP(3) NOT NULL,
    "end" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CalendarBlock_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "GoogleCalendarConnection"
ADD CONSTRAINT "GoogleCalendarConnection_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GoogleCalendarConnection"
ADD CONSTRAINT "GoogleCalendarConnection_professionalProfileId_fkey"
FOREIGN KEY ("professionalProfileId") REFERENCES "ProfessionalProfile"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarBlock"
ADD CONSTRAINT "CalendarBlock_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarBlock"
ADD CONSTRAINT "CalendarBlock_professionalProfileId_fkey"
FOREIGN KEY ("professionalProfileId") REFERENCES "ProfessionalProfile"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

