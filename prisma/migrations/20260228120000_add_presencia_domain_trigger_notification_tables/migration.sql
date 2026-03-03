-- CreateEnum
CREATE TYPE "ConversationFlow" AS ENUM ('BOOKING', 'RESCHEDULE', 'CANCEL');

-- CreateEnum
CREATE TYPE "DomainEventType" AS ENUM (
  'MESSAGE_INBOUND',
  'MESSAGE_OUTBOUND_AI',
  'MESSAGE_OUTBOUND_HUMAN',
  'APPOINTMENT_CREATED',
  'APPOINTMENT_CONFIRMED',
  'APPOINTMENT_CANCELLED',
  'APPOINTMENT_RESCHEDULED',
  'APPOINTMENT_COMPLETED',
  'APPOINTMENT_NO_SHOW',
  'CONTACT_CREATED',
  'CONTACT_STAGE_CHANGED',
  'CONTACT_BLOCKED',
  'TRIGGER_FIRED',
  'TRIGGER_COMPLETED',
  'TRIGGER_FAILED',
  'NOTIFICATION_SENT',
  'NOTIFICATION_DELIVERED',
  'NOTIFICATION_READ',
  'PROFESSIONAL_SIGNAL'
);

-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('WHATSAPP', 'APP', 'SYSTEM', 'PROFESSIONAL', 'PRESENCIA');

-- CreateEnum
CREATE TYPE "TriggerType" AS ENUM (
  'REMINDER_24H',
  'REMINDER_2H',
  'ACTIVE_CONFIRMATION',
  'POST_VISIT_FEEDBACK',
  'POST_VISIT_PRO_SIGNAL',
  'REENGAGE_30D',
  'FILL_GAP_OFFER',
  'RECURRENCE_SUGGEST',
  'WELCOME_SEQUENCE'
);

-- CreateEnum
CREATE TYPE "TriggerStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('WHATSAPP', 'APP_PUSH', 'IN_APP', 'EMAIL');

-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('SENT', 'DELIVERED', 'READ', 'FAILED');

-- CreateTable
CREATE TABLE "DomainEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT,
    "conversationId" TEXT,
    "appointmentId" TEXT,
    "type" "DomainEventType" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "payload" JSONB NOT NULL,
    "source" "EventSource" NOT NULL,
    "correlationId" TEXT,
    "causationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DomainEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TriggerTask" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT,
    "conversationId" TEXT,
    "appointmentId" TEXT,
    "type" "TriggerType" NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "status" "TriggerStatus" NOT NULL DEFAULT 'PENDING',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB,
    "idempotencyKey" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "lastError" TEXT,
    "causedByEventId" TEXT,
    "correlationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "executedAt" TIMESTAMP(3),

    CONSTRAINT "TriggerTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactBehaviorSnapshot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "totalAppointments" INTEGER NOT NULL DEFAULT 0,
    "completedCount" INTEGER NOT NULL DEFAULT 0,
    "cancelledCount" INTEGER NOT NULL DEFAULT 0,
    "noShowCount" INTEGER NOT NULL DEFAULT 0,
    "rescheduledCount" INTEGER NOT NULL DEFAULT 0,
    "confirmedOnTimeCount" INTEGER NOT NULL DEFAULT 0,
    "attendanceRate" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "noShowRate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "rescheduleRate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "confirmationRate" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "reliabilityScore" DOUBLE PRECISION NOT NULL DEFAULT 0.8,
    "avgResponseTimeMinutes" DOUBLE PRECISION,
    "lastVisitAt" TIMESTAMP(3),
    "daysSinceLastVisit" INTEGER,
    "isRecurrent" BOOLEAN NOT NULL DEFAULT false,
    "avgDaysBetweenVisits" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactBehaviorSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationState" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "lastIntent" TEXT,
    "pendingFlow" "ConversationFlow",
    "pendingData" JSONB,
    "unknownStreak" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConversationState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "contactId" TEXT,
    "userId" TEXT,
    "channel" "NotificationChannel" NOT NULL,
    "templateKey" TEXT,
    "content" TEXT NOT NULL,
    "triggerTaskId" TEXT,
    "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'SENT',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedReason" TEXT,
    "cooldownGroup" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContactBehaviorSnapshot_contactId_key" ON "ContactBehaviorSnapshot"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactBehaviorSnapshot_tenantId_contactId_key" ON "ContactBehaviorSnapshot"("tenantId", "contactId");

-- CreateIndex
CREATE INDEX "ContactBehaviorSnapshot_tenantId_reliabilityScore_idx" ON "ContactBehaviorSnapshot"("tenantId", "reliabilityScore");

-- CreateIndex
CREATE INDEX "ContactBehaviorSnapshot_tenantId_lastVisitAt_idx" ON "ContactBehaviorSnapshot"("tenantId", "lastVisitAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationState_conversationId_key" ON "ConversationState"("conversationId");

-- CreateIndex
CREATE INDEX "ConversationState_tenantId_idx" ON "ConversationState"("tenantId");

-- CreateIndex
CREATE INDEX "DomainEvent_tenantId_type_occurredAt_idx" ON "DomainEvent"("tenantId", "type", "occurredAt");

-- CreateIndex
CREATE INDEX "DomainEvent_tenantId_contactId_occurredAt_idx" ON "DomainEvent"("tenantId", "contactId", "occurredAt");

-- CreateIndex
CREATE INDEX "DomainEvent_correlationId_idx" ON "DomainEvent"("correlationId");

-- CreateIndex
CREATE INDEX "DomainEvent_conversationId_occurredAt_idx" ON "DomainEvent"("conversationId", "occurredAt");

-- CreateIndex
CREATE INDEX "DomainEvent_appointmentId_idx" ON "DomainEvent"("appointmentId");

-- CreateIndex
CREATE INDEX "TriggerTask_status_scheduledFor_idx" ON "TriggerTask"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "TriggerTask_tenantId_status_idx" ON "TriggerTask"("tenantId", "status");

-- CreateIndex
CREATE INDEX "TriggerTask_tenantId_contactId_idx" ON "TriggerTask"("tenantId", "contactId");

-- CreateIndex
CREATE INDEX "TriggerTask_appointmentId_idx" ON "TriggerTask"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "TriggerTask_idempotencyKey_key" ON "TriggerTask"("idempotencyKey");

-- CreateIndex
CREATE INDEX "NotificationDelivery_tenantId_contactId_sentAt_idx" ON "NotificationDelivery"("tenantId", "contactId", "sentAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_tenantId_channel_sentAt_idx" ON "NotificationDelivery"("tenantId", "channel", "sentAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_cooldownGroup_sentAt_idx" ON "NotificationDelivery"("cooldownGroup", "sentAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_triggerTaskId_idx" ON "NotificationDelivery"("triggerTaskId");

-- AddForeignKey
ALTER TABLE "ContactBehaviorSnapshot" ADD CONSTRAINT "ContactBehaviorSnapshot_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationState" ADD CONSTRAINT "ConversationState_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Optional: align ProfessionalAvailability with schema (remove column that no longer exists in schema)
ALTER TABLE "ProfessionalAvailability" DROP COLUMN IF EXISTS "slotMinutes";
