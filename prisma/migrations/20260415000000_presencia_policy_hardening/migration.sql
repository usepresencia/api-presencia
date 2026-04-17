-- Migration: presencia_policy_hardening
-- Sprint 3 — Policy hardening: multi-admin phones, escalation thresholds,
--             priority overrides, configurable rate limit, audit diff.

-- ── 1. TenantPresenciaPolicy: escalationAdminPhone → escalationAdminPhones ──
ALTER TABLE "TenantPresenciaPolicy"
    ADD COLUMN "escalationAdminPhones" TEXT[] NOT NULL DEFAULT '{}';

-- Migrar dado existente: mover valor anterior para o novo array (se não vazio)
UPDATE "TenantPresenciaPolicy"
SET "escalationAdminPhones" = ARRAY["escalationAdminPhone"]
WHERE "escalationAdminPhone" IS NOT NULL
  AND "escalationAdminPhone" <> '';

ALTER TABLE "TenantPresenciaPolicy"
    DROP COLUMN "escalationAdminPhone";

-- ── 2. TenantOperationalPolicy: aiRateLimitPerMinute ─────────────────────────
ALTER TABLE "TenantOperationalPolicy"
    ADD COLUMN "aiRateLimitPerMinute" INTEGER NOT NULL DEFAULT 10;

-- ── 3. TenantEscalationPolicy: dataNotFoundThreshold + priorityOverrides ─────
ALTER TABLE "TenantEscalationPolicy"
    ADD COLUMN "dataNotFoundThreshold" INTEGER NOT NULL DEFAULT 2;

ALTER TABLE "TenantEscalationPolicy"
    ADD COLUMN "priorityOverrides" JSONB DEFAULT '{}';

-- ── 4. PolicyAuditLog: changedFields ─────────────────────────────────────────
ALTER TABLE "PolicyAuditLog"
    ADD COLUMN "changedFields" TEXT[] NOT NULL DEFAULT '{}';
