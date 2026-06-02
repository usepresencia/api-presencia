-- Enriquecimento do ContactBehaviorSnapshot para personalização de prompts.
-- lifetimeValue: soma do totalPrice de appointments concluídos.
-- recentCancellations: JSON array com últimos cancelamentos (date, reason).

ALTER TABLE "ContactBehaviorSnapshot"
ADD COLUMN "lifetimeValue" DOUBLE PRECISION NOT NULL DEFAULT 0.0;

ALTER TABLE "ContactBehaviorSnapshot"
ADD COLUMN "recentCancellations" JSONB NOT NULL DEFAULT '[]';
