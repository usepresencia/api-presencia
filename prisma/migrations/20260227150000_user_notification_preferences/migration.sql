-- CreateTable UserNotificationPreferences
CREATE TABLE "UserNotificationPreferences" (
    "userId" TEXT NOT NULL,
    "receiveRemindersOnConfirm" BOOLEAN NOT NULL DEFAULT TRUE,
    "receiveEventStatusNotifications" BOOLEAN NOT NULL DEFAULT TRUE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserNotificationPreferences_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "UserNotificationPreferences"
ADD CONSTRAINT "UserNotificationPreferences_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

