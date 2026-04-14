import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DomainEventEmitterService } from './events/domain-event-emitter.service';
import { PresenciaPoliciesService } from './presencia-policies.service';
import type { TenantPolicyWithRelations } from '@/presencia/domain/presencia-policy.types';
import { EscalationEventType } from '@/presencia/domain/guards/escalation-event.enum';
import {
    PresenciaEscalationEvent,
    EscalationReason,
    EscalationPriority,
    escalationReasonToLabel,
    escalationPriorityToSymbol,
} from '@/presencia/domain/presencia-escalation.event';

/**
 * Contexto para detecção de escalação
 *
 * Contém todos os dados necessários para avaliar os 6 triggers.
 */
export interface EscalationContext {
    tenantId: string;
    conversationId: string;
    contactId?: string;
    contactName: string;
    contactPhone: string;

    /**
     * Contagem de mensagens off-topic consecutivas do cliente
     * (do ConversationState)
     */
    unknownStreak: number;

    /**
     * Contagem acumulada de erros de ferramenta nesta conversa
     * Incrementa a cada ToolExecutionError
     */
    toolErrorCount: number;

    /**
     * Últimas 5-10 mensagens do cliente (para análise de conteúdo)
     */
    recentMessages: string[];

    /**
     * Contexto adicional (padrões abusivos detectados, etc)
     */
    additionalContext?: Record<string, unknown>;
}

/**
 * Resultado de uma detecção de escalação
 *
 * Retornado quando um trigger foi detectado.
 */
export interface EscalationResult {
    detected: true;
    reason: EscalationReason;
    priority: EscalationPriority;
    escalationLogId: string;
    message: string; // Mensagem formatada para logging
}

/**
 * Resultado sem escalação
 *
 * Retornado quando nenhum trigger foi detectado.
 */
export interface NoEscalationResult {
    detected: false;
}

/**
 * PresenciaEscalationDetectorService
 *
 * Detecta quando uma conversa deve ser escalada para supervisor.
 *
 * **6 Triggers de Escalação:**
 * 1. **Legal Threat** (critical) - Cliente menciona processo/advogado
 * 2. **Abusive Language** (critical) - Padrões de linguagem abusiva
 * 3. **Repeated Off-Topic** (high) - unknownStreak >= policy.offTopicThreshold
 * 4. **Tool Error After Retries** (high) - toolErrorCount >= policy.toolErrorThreshold
 * 5. **Frustrated High** (high) - Combinação de padrões de frustração
 * 6. **Data Not Found** (normal) - Ferramentas não conseguem achar dados
 *
 * **Fluxo:**
 * 1. Buscar policy do tenant (com cache)
 * 2. Avaliar cada trigger em sequência (para no primeiro)
 * 3. Se detectado: persistir EscalationLog + emitir ESCALATION_TRIGGERED event
 * 4. Retornar resultado com detalhes da escalação
 *
 * @example
 * ```typescript
 * const result = await detector.detectAndEscalate({
 *   tenantId: 'tenant-123',
 *   conversationId: 'conv-456',
 *   contactName: 'João Silva',
 *   contactPhone: '+55 11 98765-4321',
 *   unknownStreak: 4,
 *   toolErrorCount: 2,
 *   recentMessages: ['...', '...']
 * });
 *
 * if (result.detected) {
 *   // Escalar para supervisor
 *   logger.warn(`${result.message}`);
 * }
 * ```
 */
@Injectable()
export class PresenciaEscalationDetectorService {
    private readonly logger = new Logger(PresenciaEscalationDetectorService.name);

    /**
     * Padrões regex para detecção de ameaça legal
     * Procura por termos como: sue, lawyer, process, court, legal action, etc
     * @internal
     */
    private readonly legalThreatPatterns = [
        /\bsue\b/gi,
        /\blawyer\b/gi,
        /\battorney\b/gi,
        /\bcourt\b/gi,
        /\bprocess\b/gi,
        /\blegal\s+action/gi,
        /\blawsuit\b/gi,
        /\bprocesso/gi, // Portuguese
        /\badvogado/gi,
        /\bação\s+judicial/gi,
    ];

    /**
     * Padrões regex para detecção de linguagem abusiva
     * @internal
     */
    private readonly abusiveLanguagePatterns = [
        /\bstupid\b/gi,
        /\bidiot\b/gi,
        /\bfuck/gi,
        /\bshit\b/gi,
        /\basshole\b/gi,
        /\bworthless\b/gi,
        /\bursoburro\b/gi, // Portuguese
        /\bescroto\b/gi,
        /\bestúpido\b/gi,
        /\bcretino\b/gi,
    ];

    /**
     * Padrões regex para detecção de frustração
     * @internal
     */
    private readonly frustratedPatterns = [
        /\bnever\s+works?/gi,
        /\buseless\b/gi,
        /\bwaste\s+of\s+time/gi,
        /\bso\s+(?:frustrated|angry|upset)/gi,
        /\bfed\s+up/gi,
        /\bcan't\s+(?:do|handle|use)/gi,
        /\bnunca\s+funciona/gi, // Portuguese
        /\btotalmente\s+inútil/gi,
        /\bperdendo\s+tempo/gi,
        /\bfrustrado\b/gi,
    ];

    constructor(
        private readonly prisma: PrismaService,
        private readonly policiesService: PresenciaPoliciesService,
        private readonly eventEmitter: DomainEventEmitterService,
    ) {}

    /**
     * Detecta se uma conversa deve ser escalada para supervisor
     *
     * Avalia os 6 triggers em sequência. Para no primeiro trigger detectado.
     *
     * @param context - Contexto com dados necessários para avaliação
     * @returns Resultado de escalação (detectado ou não)
     *
     * @throws Error se houver falha ao persistir EscalationLog ou emitir evento
     */
    async detectAndEscalate(
        context: EscalationContext,
    ): Promise<EscalationResult | NoEscalationResult> {
        try {
            // 1. Buscar policy do tenant (usa cache)
            const policy = await this.policiesService.get(context.tenantId);
            const escalationPolicy = policy.escalation;

            if (!escalationPolicy) {
                this.logger.warn(
                    `${EscalationEventType.ESCALATION_POLICY_LOADED}: Nenhuma escalation policy encontrada para tenant ${context.tenantId}`,
                );
                return { detected: false };
            }

            this.logger.debug(
                `${EscalationEventType.ESCALATION_POLICY_LOADED}: Policy carregada com thresholds: abusive=${escalationPolicy.abusiveLanguageThreshold}, offTopic=${escalationPolicy.offTopicThreshold}, toolError=${escalationPolicy.toolErrorThreshold}`,
            );

            // 2. Avaliar cada trigger em sequência (para no primeiro)
            const messageText = context.recentMessages.join(' ');

            // Trigger 1: Legal Threat (CRITICAL)
            if (escalationPolicy.escalateOnLegalThreat && this.detectsLegalThreat(messageText)) {
                return this.escalate(context, 'legal_threat', 'critical', policy, {
                    pattern: 'legal_threat',
                    messagePreview: messageText.substring(0, 100),
                });
            }

            // Trigger 2: Abusive Language (CRITICAL)
            const abusiveCount = this.countAbusivePatterns(messageText);
            if (abusiveCount > escalationPolicy.abusiveLanguageThreshold) {
                return this.escalate(context, 'abusive_language', 'critical', policy, {
                    pattern: 'abusive_language',
                    count: abusiveCount,
                    threshold: escalationPolicy.abusiveLanguageThreshold,
                });
            }

            // Trigger 3: Repeated Off-Topic (HIGH)
            if (context.unknownStreak >= escalationPolicy.offTopicThreshold) {
                return this.escalate(context, 'repeated_off_topic', 'high', policy, {
                    pattern: 'repeated_off_topic',
                    streak: context.unknownStreak,
                    threshold: escalationPolicy.offTopicThreshold,
                });
            }

            // Trigger 4: Tool Error After Retries (HIGH)
            if (context.toolErrorCount >= escalationPolicy.toolErrorThreshold) {
                return this.escalate(context, 'tool_error_after_retries', 'high', policy, {
                    pattern: 'tool_error_after_retries',
                    errorCount: context.toolErrorCount,
                    threshold: escalationPolicy.toolErrorThreshold,
                });
            }

            // Trigger 5: Frustrated High (HIGH)
            const frustratedCount = this.countFrustratedPatterns(messageText);
            if (frustratedCount > escalationPolicy.frustratedHighThreshold) {
                return this.escalate(context, 'frustrated_high', 'high', policy, {
                    pattern: 'frustrated_high',
                    count: frustratedCount,
                    threshold: escalationPolicy.frustratedHighThreshold,
                });
            }

            // Trigger 6: Data Not Found (NORMAL)
            if (context.toolErrorCount > 0 && context.additionalContext?.['dataUnavailable']) {
                return this.escalate(context, 'data_not_found', 'normal', policy, {
                    pattern: 'data_not_found',
                    errorCount: context.toolErrorCount,
                    dataType: context.additionalContext?.['dataType'] || 'unknown',
                });
            }

            // Nenhum trigger detectado
            return { detected: false };
        } catch (error) {
            this.logger.error(
                `${EscalationEventType.ESCALATION_DETECTION_ERROR}: Erro ao detectar escalação: ${error instanceof Error ? error.message : String(error)}`,
            );
            throw error;
        }
    }

    /**
     * Persiste escalação e emite evento de domínio
     *
     * @internal
     */
    private async escalate(
        context: EscalationContext,
        reason: EscalationReason,
        priority: EscalationPriority,
        policy: TenantPolicyWithRelations,
        escalationContext: Record<string, unknown>,
    ): Promise<EscalationResult> {
        // 1. Persistir EscalationLog
        const escalationLog = await this.prisma.escalationLog.create({
            data: {
                tenantId: context.tenantId,
                conversationId: context.conversationId,
                contactName: context.contactName,
                contactPhone: context.contactPhone,
                adminName: policy.escalationAdminPhone ? 'Supervisor' : undefined,
                reason,
                priority,

                context: escalationContext as any,
            },
        });

        this.logger.log(
            `${EscalationEventType.ESCALATION_LOG_PERSISTED}: Log #${escalationLog.id} criado para ${context.conversationId}`,
        );

        // 2. Criar evento de domínio
        const domainEvent = PresenciaEscalationEvent.create(
            {
                reason,
                priority,
                conversationId: context.conversationId,
                contactName: context.contactName,
                contactPhone: context.contactPhone,
                adminPhone: policy.escalationAdminPhone || '',
                context: escalationContext,
                detectedAt: new Date(),
            },
            {
                tenantId: context.tenantId,
                contactId: context.contactId,
                conversationId: context.conversationId,
            },
        );

        // 3. Emitir evento
        this.eventEmitter.emit(domainEvent);
        this.logger.log(
            `${EscalationEventType.ESCALATION_EVENT_EMITTED}: ESCALATION_TRIGGERED emitido para conversa ${context.conversationId}`,
        );

        // 4. Log do trigger que foi acionado
        const triggerEventType = this.getTriggerEventType(reason);
        this.logger.warn(
            `${triggerEventType}: ${escalationReasonToLabel(reason)} - ${escalationPriorityToSymbol(priority)}`,
        );

        return {
            detected: true,
            reason,
            priority,
            escalationLogId: escalationLog.id,
            message: `${triggerEventType}: ${escalationReasonToLabel(reason)} (${priority})`,
        };
    }

    /**
     * Detecta ameaça legal em texto
     * @internal
     */
    private detectsLegalThreat(text: string): boolean {
        return this.legalThreatPatterns.some(pattern => pattern.test(text));
    }

    /**
     * Conta quantos padrões abusivos foram detectados
     * @internal
     */
    private countAbusivePatterns(text: string): number {
        let count = 0;
        for (const pattern of this.abusiveLanguagePatterns) {
            const matches = text.match(pattern);
            if (matches) {
                count += matches.length;
            }
        }
        return count;
    }

    /**
     * Conta quantos padrões de frustração foram detectados
     * @internal
     */
    private countFrustratedPatterns(text: string): number {
        let count = 0;
        for (const pattern of this.frustratedPatterns) {
            const matches = text.match(pattern);
            if (matches) {
                count += matches.length;
            }
        }
        return count;
    }

    /**
     * Mapeia EscalationReason para seu EscalationEventType correspondente
     * @internal
     */
    private getTriggerEventType(reason: EscalationReason): EscalationEventType {
        const mapping: Record<EscalationReason, EscalationEventType> = {
            legal_threat: EscalationEventType.ESCALATION_LEGAL_THREAT,
            abusive_language: EscalationEventType.ESCALATION_ABUSIVE_LANGUAGE,
            repeated_off_topic: EscalationEventType.ESCALATION_REPEATED_OFF_TOPIC,
            tool_error_after_retries: EscalationEventType.ESCALATION_TOOL_ERROR,
            frustrated_high: EscalationEventType.ESCALATION_FRUSTRATED_HIGH,
            data_not_found: EscalationEventType.ESCALATION_DATA_NOT_FOUND,
        };
        return mapping[reason];
    }
}
