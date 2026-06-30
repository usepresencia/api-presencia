-- Presencia Interna: add ConversationMode enum and mode fields.
-- Closes #47.

-- 1. Create ConversationMode enum
CREATE TYPE "ConversationMode" AS ENUM ('external', 'internal');

-- 2. Add mode to Conversation (default external — zero-downtime)
ALTER TABLE "Conversation"
  ADD COLUMN "mode" "ConversationMode" NOT NULL DEFAULT 'external';

-- 3. Add professionalProfileId FK to Conversation (nullable — zero-downtime)
ALTER TABLE "Conversation"
  ADD COLUMN "professionalProfileId" TEXT;

ALTER TABLE "Conversation"
  ADD CONSTRAINT "Conversation_professionalProfileId_fkey"
  FOREIGN KEY ("professionalProfileId")
  REFERENCES "ProfessionalProfile"("id")
  ON DELETE SET NULL
  ON UPDATE CASCADE;

-- 4. Add index for tenant+professionalProfile queries on Conversation
CREATE INDEX "Conversation_tenantId_professionalProfileId_idx"
  ON "Conversation"("tenantId", "professionalProfileId");

-- 5. Add phoneE164 to ProfessionalProfile (nullable — zero-downtime)
ALTER TABLE "ProfessionalProfile"
  ADD COLUMN "phoneE164" TEXT;

-- 6. Add index for webhook O(1) lookup on ProfessionalProfile
CREATE INDEX "ProfessionalProfile_tenantId_phoneE164_idx"
  ON "ProfessionalProfile"("tenantId", "phoneE164");

-- 7. Add mode to AssistantProfile (default external — zero-downtime)
ALTER TABLE "AssistantProfile"
  ADD COLUMN "mode" "ConversationMode" NOT NULL DEFAULT 'external';

-- 8. Add compound index for mode-aware queries on AssistantProfile
CREATE INDEX "AssistantProfile_tenantId_mode_isDefault_idx"
  ON "AssistantProfile"("tenantId", "mode", "isDefault");
