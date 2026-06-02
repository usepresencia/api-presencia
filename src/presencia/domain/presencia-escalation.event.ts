import { IDomainEvent } from './domain-event.types';

/**
 * EscalationReason
 *
 * Define os 6 motivos pelos quais uma conversa pode ser escalada.
 * Cada motivo tem uma prioridade e trigger específico.
 *
 * @type {string}
 */
export type EscalationReason =
    | 'legal_threat' // Cliente ameaçou processo (crítico)
    | 'abusive_language' // Linguagem abusiva repetida (crítico)
    | 'repeated_off_topic' // Muitas mensagens off-topic (alto)
    | 'tool_error_after_retries' // Ferramenta falhou várias vezes (alto)
    | 'frustrated_high' // Cliente muito frustrado (alto)
    | 'data_not_found'; // Dados não encontrados (normal)

/**
 * EscalationPriority
 *
 * Define o nível de urgência de uma escalação.
 * Afeta como a notificação é tratada e exibida.
 *
 * @type {string}
 */
export type EscalationPriority = 'critical' | 'high' | 'normal';

/**
 * IEscalationPayload
 *
 * Payload específico de um evento de escalação.
 * Contém contexto detalhado sobre por que e quando a escalação ocorreu.
 *
 * @interface IEscalationPayload
 */
export interface IEscalationPayload {
    /**
     * Motivo da escalação
     * Um dos 6 valores definidos em EscalationReason
     */
    reason: EscalationReason;

    /**
     * Prioridade (define urgência)
     */
    priority: EscalationPriority;

    /**
     * ID da conversa que foi escalada
     */
    conversationId: string;

    /**
     * Nome do cliente (para referência)
     */
    contactName: string;

    /**
     * Telefone do cliente normalizado em E.164
     */
    contactPhone: string;

    /**
     * Telefones dos supervisores/admins para notificação (broadcast).
     * Cada item em formato E.164 (ex: +55 11 98765-4321).
     */
    adminPhones: string[];

    /**
     * Contexto adicional sobre a escalação
     * Pode incluir: mensagens suspeitas, contadores, etc
     *
     * @type {Record<string, unknown>}
     */
    context: Record<string, unknown>;

    /**
     * Timestamp quando a escalação foi detectada
     */
    detectedAt: Date;
}

/**
 * PresenciaEscalationEvent
 *
 * Factory para criar eventos de domínio de escalação.
 * Garante que todos os eventos de escalação sejam criados com os campos obrigatórios.
 *
 * @example
 * ```typescript
 * const event = PresenciaEscalationEvent.create({
 *   reason: 'legal_threat',
 *   priority: 'critical',
 *   conversationId: 'conv-123',
 *   contactName: 'João Silva',
 *   contactPhone: '+55 11 98765-4321',
 *   adminPhones: ['+55 11 91111-2222', '+55 11 93333-4444'],
 *   context: {
 *     detectedPattern: 'sue|lawsuit',
 *     messagePreview: 'I will sue you...'
 *   },
 *   detectedAt: new Date()
 * }, {
 *   tenantId: 'tenant-123',
 *   contactId: 'contact-123',
 *   conversationId: 'conv-123'
 * });
 * ```
 */
export class PresenciaEscalationEvent {
    /**
     * Cria um novo evento de domínio de escalação
     *
     * **Responsabilidades:**
     * 1. Validar que reason está em EscalationReason
     * 2. Validar que priority está em EscalationPriority
     * 3. Criar IDomainEvent com type='ESCALATION_TRIGGERED'
     * 4. Incluir o payload completo de escalação
     *
     * @param payload - Dados específicos da escalação
     * @param context - Contexto do evento (tenantId, conversationId, etc)
     * @returns IDomainEvent com type='ESCALATION_TRIGGERED'
     *
     * @throws Error se reason ou priority for inválido
     */
    static create(
        payload: IEscalationPayload,
        context: {
            tenantId: string;
            contactId?: string;
            conversationId?: string;
        },
    ): IDomainEvent {
        // Validar reason
        const validReasons: EscalationReason[] = [
            'legal_threat',
            'abusive_language',
            'repeated_off_topic',
            'tool_error_after_retries',
            'frustrated_high',
            'data_not_found',
        ];
        if (!validReasons.includes(payload.reason)) {
            throw new Error(
                `Invalid escalation reason: ${payload.reason}. ` +
                    `Must be one of: ${validReasons.join(', ')}`,
            );
        }

        // Validar priority
        const validPriorities: EscalationPriority[] = ['critical', 'high', 'normal'];
        if (!validPriorities.includes(payload.priority)) {
            throw new Error(
                `Invalid escalation priority: ${payload.priority}. ` +
                    `Must be one of: ${validPriorities.join(', ')}`,
            );
        }

        // Criar e retornar IDomainEvent
        return {
            type: 'ESCALATION_TRIGGERED',
            tenantId: context.tenantId,
            contactId: context.contactId,
            conversationId: context.conversationId || payload.conversationId,
            occurredAt: payload.detectedAt,
            payload: {
                reason: payload.reason,
                priority: payload.priority,
                conversationId: payload.conversationId,
                contactName: payload.contactName,
                contactPhone: payload.contactPhone,
                adminPhones: payload.adminPhones,
                context: payload.context,
            },
            source: 'PRESENCIA',
        };
    }
}

/**
 * Helper para mapear EscalationReason para mensagem legível
 *
 * @internal
 */
export function escalationReasonToLabel(reason: EscalationReason): string {
    const labels: Record<EscalationReason, string> = {
        legal_threat: 'Ameaça Legal',
        abusive_language: 'Linguagem Abusiva',
        repeated_off_topic: 'Off-Topic Repetido',
        tool_error_after_retries: 'Erro de Ferramenta',
        frustrated_high: 'Cliente Frustrado',
        data_not_found: 'Dados Não Encontrados',
    };
    return labels[reason];
}

/**
 * Helper para mapear EscalationPriority para símbolo/emoji
 *
 * @internal
 */
export function escalationPriorityToSymbol(priority: EscalationPriority): string {
    const symbols: Record<EscalationPriority, string> = {
        critical: '🔴',
        high: '🟠',
        normal: '🟡',
    };
    return symbols[priority];
}
