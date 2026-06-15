-- Remove content policy toggle columns that are no longer configurable via the UI.
-- These fields (canTalkAboutPricing, canTalkAboutPromo, canTalkAboutAvailability)
-- were always defaulting to true and the feature was removed from frontend and backend.

ALTER TABLE "TenantContentPolicy" DROP COLUMN IF EXISTS "canTalkAboutPricing";
ALTER TABLE "TenantContentPolicy" DROP COLUMN IF EXISTS "canTalkAboutPromo";
ALTER TABLE "TenantContentPolicy" DROP COLUMN IF EXISTS "canTalkAboutAvailability";
