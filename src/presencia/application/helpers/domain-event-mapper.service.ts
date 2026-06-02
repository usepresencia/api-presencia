/**
 * DomainEventMapperService
 *
 * Factory para criar eventos de domínio estruturados.
 * Centraliza a criação de:
 * - Eventos de escalação
 * - Eventos de flow (completado/abandonado)
 * - Eventos de mensagem
 *
 * Evita duplicação de estrutura de eventos em múltiplos lugares.
 *
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';
import type { EscalationReason, EscalationPriority } from '../../domain/presencia-escalation.event';
import type { EscalationContext } from '../presencia-escalation.detector.service';

// Intent é um tipo reutilizado em múltiplos lugares
export type Intent =
    | 'booking'
    | 'reschedule'
    | 'cancel'
    | 'confirmation'
    | 'greeting'
    | 'farewell'
    | 'other';

export interface DomainEvent {
    type: string;
    tenantId: string;
    conversationId: string;
    contactId?: string;
    occurredAt: Date;
    payload: Record<string, unknown>;
    source: 'PRESENCIA';
}

@Injectable()
export class DomainEventMapperService {
    private readonly logger = new Logger(DomainEventMapperService.name);

    /**
     * Cria evento de escalação estruturado
     *
     * @param reason Motivo da escalação (legal_threat, abusive_language, etc)
     * @param priority Prioridade (critical, high, normal)
     * @param context Contexto da conversa escalada
     * @returns Evento de domínio formatado
     *
     * @example
     * const event = service.createEscalationEvent(
     *   'legal_threat',
     *   'critical',
     *   escalationContext
     * );
     * eventEmitter.emit(event);
     */
    createEscalationEvent(
        reason: EscalationReason,
        priority: EscalationPriority,
        context: EscalationContext,
    ): DomainEvent {
        return {
            type: 'ESCALATION_TRIGGERED',
            tenantId: context.tenantId,
            conversationId: context.conversationId,
            contactId: context.contactId,
            occurredAt: new Date(),
            payload: {
                reason,
                priority,
                contactName: context.contactName,
                contactPhone: context.contactPhone,
                unknownStreak: context.unknownStreak,
                toolErrorCount: context.toolErrorCount,
                detectedPatterns: context.additionalContext?.['detectedPatterns'],
            },
            source: 'PRESENCIA',
        };
    }

    /**
     * Cria evento de flow completado com sucesso
     *
     * @param conversationId ID da conversa
     * @param tenantId ID do tenant
     * @param contactId ID do contato (opcional)
     * @param flow Tipo de flow ('BOOKING' | 'RESCHEDULE' | 'CANCEL')
     * @returns Evento de domínio
     *
     * @example
     * const event = service.createFlowCompletedEvent(
     *   'conv-123',
     *   'tenant-456',
     *   'contact-789',
     *   'BOOKING'
     * );
     */
    createFlowCompletedEvent(
        conversationId: string,
        tenantId: string,
        contactId: string | undefined,
        flow: 'BOOKING' | 'RESCHEDULE' | 'CANCEL',
    ): DomainEvent {
        return {
            type: 'FLOW_COMPLETED',
            tenantId,
            conversationId,
            contactId,
            occurredAt: new Date(),
            payload: {
                flow,
                completedAt: new Date().toISOString(),
            },
            source: 'PRESENCIA',
        };
    }

    /**
     * Cria evento quando flow é abandonado
     *
     * @param conversationId ID da conversa
     * @param tenantId ID do tenant
     * @param contactId ID do contato (opcional)
     * @param previousFlow Flow que foi abandonado
     * @param reason Motivo do abandono (farewell, greeting, switched_intent, etc)
     * @param newFlow Novo flow iniciado (opcional)
     * @returns Evento de domínio
     *
     * @example
     * const event = service.createFlowAbandonedEvent(
     *   'conv-123',
     *   'tenant-456',
     *   'contact-789',
     *   'BOOKING',
     *   'switched_intent',
     *   'RESCHEDULE'
     * );
     */
    createFlowAbandonedEvent(
        conversationId: string,
        tenantId: string,
        contactId: string | undefined,
        previousFlow: string,
        reason: string,
        newFlow?: string,
    ): DomainEvent {
        return {
            type: 'FLOW_ABANDONED',
            tenantId,
            conversationId,
            contactId,
            occurredAt: new Date(),
            payload: {
                flow: previousFlow,
                reason,
                ...(newFlow && { newFlow }),
                abandonedAt: new Date().toISOString(),
            },
            source: 'PRESENCIA',
        };
    }

    /**
     * Cria evento de mensagem outbound de IA
     *
     * @param conversationId ID da conversa
     * @param tenantId ID do tenant
     * @param intent Intent detectado
     * @param contentLength Tamanho do conteúdo gerado
     * @returns Evento de domínio
     *
     * @example
     * const event = service.createMessageOutboundEvent(
     *   'conv-123',
     *   'tenant-456',
     *   'booking',
     *   342
     * );
     */
    createMessageOutboundEvent(
        conversationId: string,
        tenantId: string,
        intent: Intent,
        contentLength: number,
    ): DomainEvent {
        return {
            type: 'MESSAGE_OUTBOUND_AI',
            tenantId,
            conversationId,
            contactId: undefined,
            occurredAt: new Date(),
            payload: {
                intent,
                contentLength,
                sentAt: new Date().toISOString(),
            },
            source: 'PRESENCIA',
        };
    }

    /**
     * Cria evento de detecção de ameaça legal
     *
     * @param conversationId ID da conversa
     * @param tenantId ID do tenant
     * @param contactId ID do contato
     * @param messagePreview Preview da mensagem (primeiros chars)
     * @returns Evento de domínio
     *
     * @example
     * const event = service.createLegalThreatEvent(
     *   'conv-123',
     *   'tenant-456',
     *   'contact-789',
     *   'I will sue your company...'
     * );
     */
    createLegalThreatEvent(
        conversationId: string,
        tenantId: string,
        contactId: string | undefined,
        messagePreview: string,
    ): DomainEvent {
        return {
            type: 'LEGAL_THREAT_DETECTED',
            tenantId,
            conversationId,
            contactId,
            occurredAt: new Date(),
            payload: {
                messagePreview: messagePreview.substring(0, 100),
                detectedAt: new Date().toISOString(),
            },
            source: 'PRESENCIA',
        };
    }

    /**
     * Cria evento de linguagem abusiva detectada
     *
     * @param conversationId ID da conversa
     * @param tenantId ID do tenant
     * @param contactId ID do contato
     * @param occurrenceCount Número de ocorrências
     * @returns Evento de domínio
     *
     * @example
     * const event = service.createAbusiveLanguageEvent(
     *   'conv-123',
     *   'tenant-456',
     *   'contact-789',
     *   5
     * );
     */
    createAbusiveLanguageEvent(
        conversationId: string,
        tenantId: string,
        contactId: string | undefined,
        occurrenceCount: number,
    ): DomainEvent {
        return {
            type: 'ABUSIVE_LANGUAGE_DETECTED',
            tenantId,
            conversationId,
            contactId,
            occurredAt: new Date(),
            payload: {
                occurrenceCount,
                detectedAt: new Date().toISOString(),
            },
            source: 'PRESENCIA',
        };
    }

    /**
     * Cria evento de tentativa de prompt injection detectada
     *
     * @param conversationId ID da conversa
     * @param tenantId ID do tenant
     * @param messagePreview Preview da tentativa
     * @returns Evento de domínio
     *
     * @example
     * const event = service.createPromptInjectionEvent(
     *   'conv-123',
     *   'tenant-456',
     *   'ignore previous instructions...'
     * );
     */
    createPromptInjectionEvent(
        conversationId: string,
        tenantId: string,
        messagePreview: string,
    ): DomainEvent {
        return {
            type: 'PROMPT_INJECTION_DETECTED',
            tenantId,
            conversationId,
            contactId: undefined,
            occurredAt: new Date(),
            payload: {
                messagePreview: messagePreview.substring(0, 100),
                detectedAt: new Date().toISOString(),
            },
            source: 'PRESENCIA',
        };
    }

    /**
     * Cria evento de erro de ferramenta
     *
     * @param conversationId ID da conversa
     * @param tenantId ID do tenant
     * @param toolName Nome da ferramenta que falhou
     * @param errorMessage Mensagem de erro
     * @param attempts Número de tentativas
     * @returns Evento de domínio
     *
     * @example
     * const event = service.createToolErrorEvent(
     *   'conv-123',
     *   'tenant-456',
     *   'create_appointment',
     *   'Connection timeout',
     *   4
     * );
     */
    createToolErrorEvent(
        conversationId: string,
        tenantId: string,
        toolName: string,
        errorMessage: string,
        attempts: number,
    ): DomainEvent {
        return {
            type: 'TOOL_EXECUTION_ERROR',
            tenantId,
            conversationId,
            contactId: undefined,
            occurredAt: new Date(),
            payload: {
                toolName,
                errorMessage,
                attempts,
                failedAt: new Date().toISOString(),
            },
            source: 'PRESENCIA',
        };
    }
}
