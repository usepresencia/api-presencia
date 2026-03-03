-- Add new columns to AssistantProfile (linguistic traits as arrays)
ALTER TABLE "AssistantProfile" ADD COLUMN IF NOT EXISTS "linguisticTraitsOpenings" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AssistantProfile" ADD COLUMN IF NOT EXISTS "linguisticTraitsFillers" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AssistantProfile" ADD COLUMN IF NOT EXISTS "linguisticTraitsEmpathyMarkers" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AssistantProfile" ADD COLUMN IF NOT EXISTS "linguisticTraitsClarificationTactics" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable AssistantProfileIntentMode
CREATE TABLE "AssistantProfileIntentMode" (
    "id" TEXT NOT NULL,
    "assistantProfileId" TEXT NOT NULL,
    "intentKey" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "AssistantProfileIntentMode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssistantProfileIntentMode_assistantProfileId_intentKey_key" ON "AssistantProfileIntentMode"("assistantProfileId", "intentKey");
CREATE INDEX "AssistantProfileIntentMode_assistantProfileId_idx" ON "AssistantProfileIntentMode"("assistantProfileId");

-- CreateTable AssistantProfileToneAdjustment
CREATE TABLE "AssistantProfileToneAdjustment" (
    "id" TEXT NOT NULL,
    "assistantProfileId" TEXT NOT NULL,
    "intentKey" TEXT NOT NULL,
    "styleModifier" TEXT,
    "temperature" DOUBLE PRECISION,

    CONSTRAINT "AssistantProfileToneAdjustment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssistantProfileToneAdjustment_assistantProfileId_intentKey_key" ON "AssistantProfileToneAdjustment"("assistantProfileId", "intentKey");
CREATE INDEX "AssistantProfileToneAdjustment_assistantProfileId_idx" ON "AssistantProfileToneAdjustment"("assistantProfileId");

-- AddForeignKey
ALTER TABLE "AssistantProfileIntentMode" ADD CONSTRAINT "AssistantProfileIntentMode_assistantProfileId_fkey" FOREIGN KEY ("assistantProfileId") REFERENCES "AssistantProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantProfileToneAdjustment" ADD CONSTRAINT "AssistantProfileToneAdjustment_assistantProfileId_fkey" FOREIGN KEY ("assistantProfileId") REFERENCES "AssistantProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Migrate data: intentModes Json -> AssistantProfileIntentMode
INSERT INTO "AssistantProfileIntentMode" ("id", "assistantProfileId", "intentKey", "value")
SELECT gen_random_uuid()::text, ap."id", t.key, t.value
FROM "AssistantProfile" ap, jsonb_each_text(COALESCE(ap."intentModes", '{}'::jsonb)) AS t(key, value);

-- Migrate data: toneAdjustmentsByIntent Json -> AssistantProfileToneAdjustment
INSERT INTO "AssistantProfileToneAdjustment" ("id", "assistantProfileId", "intentKey", "styleModifier", "temperature")
SELECT gen_random_uuid()::text, ap."id", t.key, (t.value->>'styleModifier'), (t.value->>'temperature')::double precision
FROM "AssistantProfile" ap, jsonb_each(COALESCE(ap."toneAdjustmentsByIntent", '{}'::jsonb)) AS t(key, value);

-- Migrate data: linguisticTraits Json -> 4 columns
UPDATE "AssistantProfile" SET
  "linguisticTraitsOpenings" = COALESCE((SELECT array_agg(elem::text) FROM jsonb_array_elements_text(COALESCE("linguisticTraits"->'openings', '[]'::jsonb)) AS elem), ARRAY[]::text[]),
  "linguisticTraitsFillers" = COALESCE((SELECT array_agg(elem::text) FROM jsonb_array_elements_text(COALESCE("linguisticTraits"->'fillers', '[]'::jsonb)) AS elem), ARRAY[]::text[]),
  "linguisticTraitsEmpathyMarkers" = COALESCE((SELECT array_agg(elem::text) FROM jsonb_array_elements_text(COALESCE("linguisticTraits"->'empathyMarkers', '[]'::jsonb)) AS elem), ARRAY[]::text[]),
  "linguisticTraitsClarificationTactics" = COALESCE((SELECT array_agg(elem::text) FROM jsonb_array_elements_text(COALESCE("linguisticTraits"->'clarificationTactics', '[]'::jsonb)) AS elem), ARRAY[]::text[])
WHERE "linguisticTraits" IS NOT NULL;

-- Drop old JSON columns
ALTER TABLE "AssistantProfile" DROP COLUMN IF EXISTS "intentModes";
ALTER TABLE "AssistantProfile" DROP COLUMN IF EXISTS "toneAdjustmentsByIntent";
ALTER TABLE "AssistantProfile" DROP COLUMN IF EXISTS "linguisticTraits";
