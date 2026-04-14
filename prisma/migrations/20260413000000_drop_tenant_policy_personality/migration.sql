-- Drop personality column from TenantPresenciaPolicy.
-- Personality now lives exclusively in AssistantProfile.
ALTER TABLE "TenantPresenciaPolicy" DROP COLUMN "personality";
