-- Migrate data from PresenciaConfig to AssistantProfile, then drop PresenciaConfig.
-- For each tenant's configJson.profiles[], insert one AssistantProfile row; mark default via configJson.defaultProfileId.

INSERT INTO "AssistantProfile" (
    "id",
    "tenantId",
    "name",
    "personaBackground",
    "speakingStyle",
    "principles",
    "avoid",
    "intentModes",
    "toneAdjustmentsByIntent",
    "salesStrategy",
    "linguisticTraits",
    "tone",
    "isActive",
    "isDefault",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    pc."tenantId",
    COALESCE(p->>'name', 'Assistente'),
    COALESCE(p->>'personaBackground', ''),
    COALESCE(p->>'speakingStyle', ''),
    COALESCE(
        (SELECT array_agg(elem::text) FROM jsonb_array_elements_text(COALESCE(p->'principles', '[]'::jsonb)) AS elem),
        ARRAY[]::text[]
    ),
    COALESCE(
        (SELECT array_agg(elem::text) FROM jsonb_array_elements_text(COALESCE(p->'avoid', '[]'::jsonb)) AS elem),
        ARRAY[]::text[]
    ),
    COALESCE(p->'intentModes', '{}'::jsonb),
    COALESCE(p->'toneAdjustmentsByIntent', '{}'::jsonb),
    p->>'salesStrategy',
    p->'linguisticTraits',
    p->>'tone',
    true,
    (p->>'id') = (pc."configJson"->>'defaultProfileId'),
    NOW(),
    NOW()
FROM "PresenciaConfig" pc,
     jsonb_array_elements(COALESCE(pc."configJson"->'profiles', '[]'::jsonb)) AS p;

-- Drop PresenciaConfig
ALTER TABLE "PresenciaConfig" DROP CONSTRAINT IF EXISTS "PresenciaConfig_tenantId_fkey";
DROP TABLE "PresenciaConfig";
