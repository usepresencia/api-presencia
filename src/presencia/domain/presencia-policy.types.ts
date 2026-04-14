/**
 * Tipos centralizados para política de Presencia de Tenant.
 * @module presencia/domain
 * @author Agendaflow <@agendaflow.com.br>
 */
import type { Prisma } from '@prisma/client';

/**
 * TenantPresenciaPolicy com todas as relations carregadas.
 * Corrige typo anterior: TenantPoliciy → TenantPolicy
 */
export type TenantPolicyWithRelations = Prisma.TenantPresenciaPolicyGetPayload<{
    include: {
        operational: true;
        content: true;
        escalation: true;
    };
}>;
