import { Injectable } from '@nestjs/common';
import type { MessageChannel } from '../../domain/conversation.types';
import type { GuardCategory, PresenciaGuardPolicy } from '../../domain/guard-policy.types';
import type { TenantPolicyWithRelations } from '../../domain/presencia-policy.types';

const ALL_CATEGORIES: GuardCategory[] = ['HEALTH', 'LEGAL', 'INTERNAL', 'CROSS_TENANT', 'SECURITY'];

function isGuardCategory(value: string): value is GuardCategory {
    return (ALL_CATEGORIES as string[]).includes(value);
}

/**
 * Serviço responsável por resolver a política de guards (conteúdo proibido)
 * para um determinado tenant/canal.
 *
 * Sprint 2 #2.2b: `enabledCategories` passa a ser um **opt-out** por tenant.
 * A política padrão continua sendo todas as categorias habilitadas; tenants
 * podem desabilitar categorias específicas em `TenantContentPolicy.disabledGuardCategories`
 * (ex.: uma clínica pode remover `HEALTH` para não bloquear conversas legítimas).
 */
@Injectable()
export class GuardPolicyService {
    /**
     * Resolve a política de guards para um tenant/canal.
     *
     * @param tenantId   ID do tenant (ainda não usado para diferenciação — placeholder)
     * @param channel    Canal (ainda não usado — placeholder)
     * @param tenantPolicy Política carregada do tenant (opcional). Quando presente,
     *                     aplica-se o opt-out de `content.disabledGuardCategories`.
     */
    getPolicyFor(
        tenantId: string,
        channel: MessageChannel,
        tenantPolicy?: TenantPolicyWithRelations | null,
    ): PresenciaGuardPolicy {
        void tenantId;
        void channel;

        const disabledRaw = (
            tenantPolicy?.content as { disabledGuardCategories?: string[] } | undefined
        )?.disabledGuardCategories;
        const disabled = new Set<GuardCategory>((disabledRaw ?? []).filter(isGuardCategory));

        return {
            enabledCategories: ALL_CATEGORIES.filter(c => !disabled.has(c)),
        };
    }
}
