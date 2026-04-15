-- Sprint 2 #2.2b — enabledCategories vira opt-out por tenant.
-- Adiciona coluna `disabledGuardCategories` ao TenantContentPolicy
-- para permitir que tenants (ex.: clínicas, escritórios de advocacia)
-- desabilitem categorias específicas do content guard.

ALTER TABLE "TenantContentPolicy"
ADD COLUMN "disabledGuardCategories" TEXT[] DEFAULT ARRAY[]::TEXT[];
