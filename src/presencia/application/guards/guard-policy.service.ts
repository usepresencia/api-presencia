import { Injectable } from '@nestjs/common';
import type { MessageChannel } from '../../domain/conversation.types';
import type { GuardCategory, PresenciaGuardPolicy } from '../../domain/guard-policy.types';

const ALL_CATEGORIES: GuardCategory[] = ['HEALTH', 'LEGAL', 'INTERNAL', 'CROSS_TENANT', 'SECURITY'];

/**
 * Serviço responsável por resolver a política de guards (conteúdo proibido)
 * para um determinado tenant/canal.
 *
 * Implementação inicial: política default restritiva (todas as categorias
 * habilitadas). Futuras evoluções podem carregar overrides por tenant/canal
 * a partir de banco de dados ou configuração externa.
 */
@Injectable()
export class GuardPolicyService {
    getPolicyFor(tenantId: string, channel: MessageChannel): PresenciaGuardPolicy {
        // Por enquanto não diferenciamos por tenant/canal, mas mantemos a
        // assinatura para futuras customizações.
        void tenantId;
        void channel;
        return {
            enabledCategories: [...ALL_CATEGORIES],
        };
    }
}
