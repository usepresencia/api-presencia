/**
 * EscalationOrchestratorService
 *
 * Centraliza toda a lógica de orquestração de escalation que estava triplicada
 * em PresenciaService. Responsável por:
 *
 * 1. Montar EscalationContext com lookup seguro de contato (guard para contactId null)
 * 2. Chamar detectAndEscalate
 * 3. Se detectado: persistir estado, desativar presencia, emitir WS, notificar admin
 * 4. Retornar resultado com flag + mensagem padrão
 *
 * @module presencia/application/escalation
 * @author Presencia
 */
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IConversationRepository } from '@/presencia/domain/conversation.repository.interface';
import { Inject } from '@nestjs/common';
import { PresenciaEscalationDetectorService } from '../presencia-escalation.detector.service';
import { PresenciaEscalationNotificationService } from '../presencia-escalation-notification.service';
import { ConversationStateManagerService } from '../conversation-state-manager.service';
import { PresenciaWebSocketGateway } from '@/presencia/presentation/websocket.gateway';
import type { TenantPolicyWithRelations } from '@/presencia/domain/presencia-policy.types';

export interface EscalationTriggerInput {
    trigger:
        | 'unknown_streak'
        | 'tool_loop_exhausted'
        | 'tool_error'
        | 'post_guard_violation'
        | 'turn_timeout'
        | 'hallucination_detected';
    tenantId: string;
    conversationId: string;
    contactId?: string;
    unknownStreak: number;
    toolErrorCount: number;
    /** Contagem de retornos vazios/nulos de ferramentas de dados nesta conversa */
    dataNotFoundCount?: number;
    /** Mensagens já redacted (BUG 2.4) */
    redactedRecentMessages: string[];
    policy: TenantPolicyWithRelations;
    /** Sprint 2 #2.2c — categoria bloqueada pelo post-guard (quando trigger='post_guard_violation') */
    blockedCategory?: string;
}

export interface EscalationOutcome {
    escalated: boolean;
    reason?: string;
    message?: string;
}

const ESCALATION_REPLY =
    'Desculpe, estou com um problema no sistema e vou chamar um colega para me ajudar, só um momento';

@Injectable()
export class EscalationOrchestratorService {
    private readonly logger = new Logger(EscalationOrchestratorService.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        private readonly escalationDetector: PresenciaEscalationDetectorService,
        private readonly escalationNotification: PresenciaEscalationNotificationService,
        private readonly stateManager: ConversationStateManagerService,
        private readonly wsGateway: PresenciaWebSocketGateway,
    ) {}

    /**
     * Executa o fluxo completo de escalation.
     *
     * @returns EscalationOutcome — se escalated=true, message é a resposta a retornar ao cliente
     */
    async execute(input: EscalationTriggerInput): Promise<EscalationOutcome> {
        const {
            trigger,
            tenantId,
            conversationId,
            contactId,
            unknownStreak,
            toolErrorCount,
            dataNotFoundCount = 0,
            redactedRecentMessages,
            policy,
        } = input;

        // BUG 3.6 — Guard: busca contato apenas se contactId está presente
        let contactName = 'Unknown';
        let contactPhone = 'Unknown';
        if (contactId) {
            const contact = await this.prisma.contact.findUnique({
                where: { id: contactId },
                select: { name: true, phoneE164: true },
            });
            contactName = contact?.name ?? 'Unknown';
            contactPhone = contact?.phoneE164 ?? 'Unknown';
        }

        const escalationContext = {
            tenantId,
            conversationId,
            contactId: contactId ?? undefined,
            contactName,
            contactPhone,
            unknownStreak,
            toolErrorCount,
            dataNotFoundCount,
            recentMessages: redactedRecentMessages,
        };

        // Sprint 2 #2.2c — post-guard violation: força escalation (em vez de drop silencioso)
        if (trigger === 'post_guard_violation') {
            this.logger.warn(
                `[POST_GUARD_ESCALATION]: Post-guard blocked category=${input.blockedCategory} for conversation ${conversationId}`,
            );
            const escalationLogId = await this.createEscalationLog(
                tenantId,
                conversationId,
                contactName,
                contactPhone,
                'tool_error_after_retries',
                'high',
            );
            await this.persistAndNotify(
                conversationId,
                tenantId,
                'tool_error_after_retries',
                escalationContext,
                policy,
                {
                    detected: true,
                    reason: 'tool_error_after_retries' as any,
                    priority: 'high' as any,
                    escalationLogId,
                    message: `Post-guard bloqueou categoria ${input.blockedCategory}`,
                },
            );
            return {
                escalated: true,
                reason: `post_guard_${input.blockedCategory}`,
                message: ESCALATION_REPLY,
            };
        }

        // Sprint 3 — hallucination_detected: LLM afirmou fatos sem respaldo de tool results
        if (trigger === 'hallucination_detected') {
            this.logger.error(
                `[HALLUCINATION_ESCALATION]: Grounding factual falhou para conversation ${conversationId}`,
            );
            const escalationLogId = await this.createEscalationLog(
                tenantId,
                conversationId,
                contactName,
                contactPhone,
                'data_not_found',
                'high',
            );
            await this.persistAndNotify(
                conversationId,
                tenantId,
                'data_not_found',
                escalationContext,
                policy,
                {
                    detected: true,
                    reason: 'data_not_found' as any,
                    priority: 'high' as any,
                    escalationLogId,
                    message: 'LLM afirmou fatos sem respaldo de tool results (grounding falhou)',
                },
            );
            return {
                escalated: true,
                reason: 'hallucination_detected',
                message: ESCALATION_REPLY,
            };
        }

        // Sprint 2 #2.8 — turn timeout: AI+tools excedeu 30s, força escalation
        if (trigger === 'turn_timeout') {
            this.logger.error(
                `[TURN_TIMEOUT_ESCALATION]: Turn timeout forcing escalation for conversation ${conversationId}`,
            );
            const escalationLogId = await this.createEscalationLog(
                tenantId,
                conversationId,
                contactName,
                contactPhone,
                'turn_timeout',
                'high',
            );
            await this.persistAndNotify(
                conversationId,
                tenantId,
                'turn_timeout',
                escalationContext,
                policy,
                {
                    detected: true,
                    reason: 'tool_error_after_retries' as any,
                    priority: 'high' as any,
                    escalationLogId,
                    message: 'Turno de IA excedeu o tempo limite de 30s',
                },
            );
            return {
                escalated: true,
                reason: 'turn_timeout',
                message: ESCALATION_REPLY,
            };
        }

        // Para tool_loop_exhausted forçamos escalation diretamente
        if (trigger === 'tool_loop_exhausted') {
            this.logger.error(
                `[TOOL_LOOP_EXHAUSTED]: Forcing escalation for conversation ${conversationId}`,
            );
            const escalationLogId = await this.createEscalationLog(
                tenantId,
                conversationId,
                contactName,
                contactPhone,
                'tool_error_after_retries',
                'high',
            );
            await this.persistAndNotify(
                conversationId,
                tenantId,
                'tool_error_after_retries',
                escalationContext,
                policy,
                {
                    detected: true,
                    reason: 'tool_error_after_retries' as any,
                    priority: 'high' as any,
                    escalationLogId,
                    message: 'Loop de chamadas de ferramenta esgotado',
                },
            );
            return {
                escalated: true,
                reason: 'tool_error_after_retries',
                message: ESCALATION_REPLY,
            };
        }

        // Para outros triggers: detectar primeiro
        const escalationResult = await this.escalationDetector.detectAndEscalate(escalationContext);

        if (!escalationResult.detected) {
            return { escalated: false };
        }

        this.logger.warn(
            `[ESCALATION_TRIGGERED]: trigger=${trigger}, reason=${escalationResult.reason}, conversation=${conversationId}`,
        );

        await this.persistAndNotify(
            conversationId,
            tenantId,
            escalationResult.reason,
            escalationContext,
            policy,
            escalationResult,
        );

        return { escalated: true, reason: escalationResult.reason, message: ESCALATION_REPLY };
    }

    /**
     * Persiste uma EscalationLog real para os triggers "forçados" (post-guard,
     * hallucination, turn timeout, tool loop exhausted), que antes usavam IDs
     * fixos em string (ex: 'fallback', 'post-guard') em vez de um id real do
     * banco. Isso fazia `notifyAdmin` sempre lançar ao tentar atualizar
     * `EscalationLog.notificationSentAt` por um id inexistente (P2025), e
     * deixava a conversa travada com presenciaEnabled=false para sempre —
     * sem nenhuma EscalationLog real para resolver pelo painel.
     */
    private async createEscalationLog(
        tenantId: string,
        conversationId: string,
        contactName: string,
        contactPhone: string,
        reason: string,
        priority: 'critical' | 'high' | 'normal',
    ): Promise<string> {
        const log = await this.prisma.escalationLog.create({
            data: { tenantId, conversationId, contactName, contactPhone, reason, priority },
        });
        return log.id;
    }

    private async persistAndNotify(
        conversationId: string,
        tenantId: string,
        reason: string,
        escalationContext: Parameters<PresenciaEscalationNotificationService['notifyAdmin']>[1],
        policy: TenantPolicyWithRelations,
        escalationResult: Parameters<PresenciaEscalationNotificationService['notifyAdmin']>[0],
    ): Promise<void> {
        await this.stateManager.markEscalated(conversationId, tenantId, reason);
        await this.conversationRepo.updatePresenciaEnabled(conversationId, false);
        this.wsGateway.emitPresenciaStatusChange(tenantId, conversationId, false);
        // BUG 3.1 + 3.4: policy.escalation pode ser null — notifyAdmin já trata internamente
        await this.escalationNotification.notifyAdmin(escalationResult, escalationContext, policy);
    }
}
