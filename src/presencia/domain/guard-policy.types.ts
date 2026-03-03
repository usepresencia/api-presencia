import type { MessageChannel } from './conversation.types';

export type GuardCategory = 'HEALTH' | 'LEGAL' | 'INTERNAL' | 'CROSS_TENANT' | 'SECURITY';

export interface PresenciaGuardPolicy {
    /**
     * Categorias de conteúdo proibido ativas para este contexto
     * (tenant/canal). Por padrão, todos os guards são habilitados.
     */
    enabledCategories: GuardCategory[];
}

export interface GuardEvaluationResult {
    decision: 'allow' | 'deny';
    category?: GuardCategory;
    reason?: string;
}

export interface GuardRequestContext {
    tenantId: string;
    channel: MessageChannel;
    message: string;
}
