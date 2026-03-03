/*
  Warnings:

  - A unique constraint covering the columns `[professionalProfileId,externalEventId,calendarId]` on the table `CalendarBlock` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[professionalProfileId,calendarId]` on the table `GoogleCalendarConnection` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "Review_tenantId_userId_createdAt_idx";

-- AlterTable
ALTER TABLE "AssistantProfile" ALTER COLUMN "principles" DROP DEFAULT,
ALTER COLUMN "avoid" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "CalendarBlock_tenantId_professionalProfileId_start_end_idx" ON "CalendarBlock"("tenantId", "professionalProfileId", "start", "end");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarBlock_professionalProfileId_externalEventId_calenda_key" ON "CalendarBlock"("professionalProfileId", "externalEventId", "calendarId");

-- CreateIndex
CREATE INDEX "GoogleCalendarConnection_tenantId_professionalProfileId_idx" ON "GoogleCalendarConnection"("tenantId", "professionalProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleCalendarConnection_professionalProfileId_calendarId_key" ON "GoogleCalendarConnection"("professionalProfileId", "calendarId");
